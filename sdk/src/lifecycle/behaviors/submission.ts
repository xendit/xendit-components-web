import { createPaymentRequest, createPaymentToken } from "../../api";
import { ChannelProperties, MockActionType } from "../../backend-types/channel";
import {
  BffPaymentEntity,
  BffPaymentEntityType,
  BffPaymentRequest,
  BffPaymentToken,
  toPaymentEntity,
} from "../../backend-types/payment-entity";
import { BffSessionType } from "../../backend-types/session";
import {
  InternalBehaviorTreeUpdateEvent,
  InternalNeedsRerenderEvent,
  InternalOneclickSubmissionEndEvent,
  InternalScheduleMockUpdateEvent,
  InternalUpdateWorldState,
} from "../../private-event-types";
import {
  XenditPaymentRequestCreatedEvent,
  XenditPaymentTokenCreatedEvent,
  XenditSubmissionBeginEvent,
  XenditSubmissionResumeEvent,
  XenditSubmissionEndEvent,
} from "../../public-event-types";
import {
  makeTestPaymentRequest,
  makeTestPaymentToken,
} from "../../data/test-data-modifiers";
import {
  AbortError,
  assert,
  cancellableSleep,
  isAbortError,
  MOCK_NETWORK_DELAY_MS,
  ParsedSdkKey,
} from "../../utils";
import { BlackboardType } from "../behavior-tree";
import { Behavior } from "../behavior-tree-runner";
import { NetworkError } from "../../networking";
import { discardPaymentEntity } from "./utils/discard";
import {
  BffCustomer,
  CreatePaymentRequestCustomer,
  CustomerDetails,
} from "../../backend-types/customer";
import {
  buildCustomerFieldPlan,
  mapCustomerDetailsToPayload,
  parseCustomerFieldsConfig,
} from "../../customer-fields";
import { SessionTelemetryScope } from "../../telemetry";
import { TelemetryEvents } from "../../telemetry-events";
import { inferSubmissionEndReason } from "./utils-submission";
import { BffSubscription } from "../../backend-types/subscription";

export type SubmissionError = {
  text: string[];
  code: string;
};

export class SubmissionBehavior implements Behavior {
  private exited = false;

  // the submission promise and an abortcontroller for that same promise
  private submission: {
    abortController: AbortController;
    promise: Promise<void>;
  } | null = null;

  // the submission type *at time of submissison* affects the submission end event
  // it can change at any time so we store snapshot
  private submissionType: BlackboardType["submissionRequested"] | null = null;
  // the error that occurred during the submission
  private submissionError: Error | SubmissionError | null = null;

  // telemetry scope for the begin submission event
  private telemetryScope: SessionTelemetryScope | null = null;

  constructor(private bb: BlackboardType) {}

  enter() {
    let doSubmit = false;
    switch (this.bb.submissionRequested) {
      case "normal":
        // regular submission event
        this.bb.dispatchEvent(new XenditSubmissionBeginEvent());
        this.submissionType = "normal";
        doSubmit = true;
        break;
      case "resume":
        // for resumes, we won't be submitting
        this.bb.dispatchEvent(new XenditSubmissionResumeEvent());
        this.submissionType = "resume";
        doSubmit = false;
        break;
      case "oneclick":
        // do submission but don't fire submission events
        this.submissionType = "oneclick";
        doSubmit = true;
        break;
    }

    if (doSubmit) {
      this.bb.dispatchEvent(new InternalScheduleMockUpdateEvent(null));
      this.submit();
    }
  }

  exit() {
    this.exited = true;

    assert(this.bb.world?.session);
    const t = this.bb.sdk.t;

    // If session is not complete or pending, discard payment entity
    const paymentEntity = this.bb.world.paymentEntity;
    if (
      this.bb.world.session.status !== "COMPLETED" &&
      this.bb.world.session.status !== "PENDING" &&
      paymentEntity
    ) {
      discardPaymentEntity(
        paymentEntity,
        this.bb.dispatchEvent,
        this.bb.telemetry,
      );
    }

    // Determine reason for submission end
    const inferredEndReason = inferSubmissionEndReason(
      this.bb.world.session,
      paymentEntity,
      this.submissionError,
      t,
    );
    let reason = inferredEndReason.reason;
    const { userErrorMessage, developerErrorMessage } = inferredEndReason;
    if (reason) {
      // ok, we got a reason from the infer function
    } else if (this.submission) {
      // we didn't get a reason from the infer function but the request was sent and never finished
      reason = "REQUEST_ABORTED";
    } else {
      // the only reason left is that the user bailed out
      reason = "ACTION_ABORTED";
    }

    // Dispatch submission end event
    switch (this.submissionType) {
      case "normal":
      case "resume":
        // submission end fires normally on normal and resume cases
        this.bb.dispatchEvent(
          new XenditSubmissionEndEvent(
            reason,
            userErrorMessage,
            developerErrorMessage,
          ),
        );
        break;
      case "oneclick":
        // fire different event name for oneclick
        this.bb.dispatchEvent(
          new InternalOneclickSubmissionEndEvent(
            reason,
            userErrorMessage,
            developerErrorMessage,
          ),
        );
        break;
    }

    // Abort ongoing submission request (the error will be ignored)
    if (this.submission) {
      this.submission?.abortController.abort(new AbortError());
      this.submission = null;
    }

    // Ensure submit flag is reset
    this.bb.submissionRequested = false;

    // Schedule rerender (to clear the inert attribute on the active component)
    this.bb.dispatchEvent(new InternalNeedsRerenderEvent());

    // clear telemetry event
    if (this.telemetryScope) {
      this.bb.telemetry.popScope(this.telemetryScope);
      this.telemetryScope = null;
    }
  }

  private submit() {
    if (!this.bb.world?.session) {
      throw new Error("Session object missing");
    }

    if (!this.bb.channel) {
      throw new Error("Channel missing");
    }

    if (this.bb.instantSubmissionError) {
      this.bb.submissionRequested = false;
      this.submissionError = this.bb.instantSubmissionError;
      this.bb.instantSubmissionError = null;
      this.bb.dispatchEvent(new InternalBehaviorTreeUpdateEvent());
      return;
    }

    // telemetry for payment entity creation
    this.telemetryScope = this.bb.telemetry.appendAndPushScope(
      TelemetryEvents.AttemptBegin(true),
    );

    const sessionType = this.bb.world?.session?.session_type;
    const channelCode = this.bb.channel.channel_code;
    const subscription = this.bb.world?.session?.subscription;
    const mockActionType = getMockActionType(this.bb);
    const channelProperties = this.bb.channelProperties ?? {};
    const abortController = new AbortController();

    // save if session allows it, channel allows it, and user opted in
    const savePaymentMethod =
      (this.bb.world.session.allow_save_payment_method === "OPTIONAL" ||
        this.bb.world.session.allow_save_payment_method === "FORCED") &&
      this.bb.channel?.allow_save &&
      this.bb.channelData?.savePaymentMethod;

    // send customer details if channel wants it, and merchant did NOT already give us a customer
    // when the customer details form is active, it is the only source of customer data
    const customerDetailsPlan = buildCustomerFieldPlan({
      sessionMode: this.bb.world.session.mode,
      hasCustomer: !!this.bb.world.customer,
      config: parseCustomerFieldsConfig(
        this.bb.world.settings?.customer_fields,
      ),
      channelRequiresCustomerDetails:
        !!this.bb.channel.requires_customer_details,
      values: this.bb.customerDetailsFormValues,
    });
    let customerDetails:
      CreatePaymentRequestCustomer | CustomerDetails | undefined;
    if (customerDetailsPlan.active) {
      customerDetails = mapCustomerDetailsToPayload(
        customerDetailsPlan,
        this.bb.customerDetailsFormValues,
      );
    } else {
      customerDetails =
        this.bb.channel?.requires_customer_details && !this.bb.world.customer
          ? (this.bb.channelData?.customerDetails ?? { given_names: "" })
          : undefined;
    }

    // make actual request
    const promise = asyncSubmit(
      this.bb.sdkKey,
      this.bb.mock,
      sessionType,
      channelCode,
      mockActionType,
      channelProperties,
      abortController,
      savePaymentMethod,
      customerDetails,
      subscription,
    )
      .then(({ paymentEntity, customer }) => {
        // clear abort controller since the request is complete
        this.submission = null;

        // events for payment entity created
        switch (paymentEntity.type) {
          case BffPaymentEntityType.PaymentRequest:
            this.bb.dispatchEvent(
              new XenditPaymentRequestCreatedEvent(paymentEntity.id),
            );
            this.bb.telemetry.appendAndPushScope(
              TelemetryEvents.Attempt_PR(true, paymentEntity.id),
            );
            break;
          case BffPaymentEntityType.PaymentToken:
            this.bb.dispatchEvent(
              new XenditPaymentTokenCreatedEvent(paymentEntity.id),
            );
            this.bb.telemetry.appendAndPushScope(
              TelemetryEvents.Attempt_PT(true, paymentEntity.id),
            );
            break;
          default:
            paymentEntity satisfies never;
        }

        // TODO: the payment-entity-created event should be sent only after the updateWorld call but that causes a behavior tree update which would cause events to fire in the wrong order
        this.bb.dispatchEvent(
          new InternalUpdateWorldState({
            paymentEntity,
            customer,
            sessionTokenRequestId:
              paymentEntity.entity.session_token_request_id,
          }),
        );
      })
      .catch((error) => {
        if (isAbortError(error)) return;

        console.error("Submission failed:", error);

        // telemetry for failure to create payment entity
        this.bb.telemetry.append(
          TelemetryEvents.Attempt_Error(
            false,
            error?.errorResponse?.error_code,
          ),
        );

        // avoid dispatching an event after exit
        if (!this.exited) {
          // set the error flag and exit the submission
          this.bb.submissionRequested = false;

          if (error instanceof NetworkError) {
            this.submissionError = {
              text: [
                error.errorResponse.error_content?.title,
                error.errorResponse.error_content?.message_1,
                error.errorResponse.error_content?.message_2,
              ].filter((str) => str !== undefined),
              code: error.errorResponse.error_code,
            };
          } else {
            this.submissionError = error;
          }

          if (
            error instanceof NetworkError &&
            error.errorResponse.error_code === "SESSION_EXPIRED"
          ) {
            // the server says the deadline has passed, count the TTL as run out
            this.bb.sessionRecvTime = 0;
          }
          this.bb.dispatchEvent(new InternalBehaviorTreeUpdateEvent());
        }
      });

    this.submission = {
      abortController,
      promise,
    };
  }
}

async function asyncSubmit(
  sdkKey: ParsedSdkKey,
  mock: boolean,
  sessionType: BffSessionType,
  channelCode: string,
  mockActionType: MockActionType | undefined,
  channelProperties: ChannelProperties,
  abortController: AbortController,
  savePaymentMethod: boolean | undefined,
  customerDetails: CreatePaymentRequestCustomer | CustomerDetails | undefined,
  subscription: BffSubscription | undefined,
): Promise<{
  paymentEntity: BffPaymentEntity;
  customer: BffCustomer | undefined;
}> {
  let result: BffPaymentToken | BffPaymentRequest;
  if (mock) {
    // mock implementation
    switch (sessionType) {
      case "PAY": {
        await cancellableSleep(MOCK_NETWORK_DELAY_MS, abortController.signal);
        result = makeTestPaymentRequest(
          channelCode,
          mockActionType,
          customerDetails,
        );
        break;
      }
      case "SAVE": {
        await cancellableSleep(MOCK_NETWORK_DELAY_MS, abortController.signal);
        result = makeTestPaymentToken(channelCode, mockActionType);
        break;
      }
      case "SUBSCRIPTION": {
        assert<BffSubscription>(subscription);
        await cancellableSleep(MOCK_NETWORK_DELAY_MS, abortController.signal);
        if (subscription.require_payment_to_activate) {
          result = makeTestPaymentRequest(
            channelCode,
            mockActionType,
            customerDetails,
          );
        } else {
          result = makeTestPaymentToken(channelCode, mockActionType);
        }
        break;
      }
      default: {
        throw new Error(`The session type ${sessionType} is not supported.`);
      }
    }
  } else {
    // real implementation
    switch (sessionType) {
      case "PAY": {
        result = await createPaymentRequest(
          sdkKey,
          {
            session_id: sdkKey.sessionAuthKey,
            channel_code: channelCode,
            channel_properties: channelProperties,
            save_payment_method: savePaymentMethod,
            customer: customerDetails,
          },
          null,
          null,
          abortController.signal,
        );
        break;
      }
      case "SAVE": {
        result = await createPaymentToken(
          sdkKey,
          {
            session_id: sdkKey.sessionAuthKey,
            channel_code: channelCode,
            channel_properties: channelProperties,
          },
          null,
          null,
          abortController.signal,
        );
        break;
      }
      case "SUBSCRIPTION": {
        assert<BffSubscription>(subscription);
        if (subscription.require_payment_to_activate) {
          result = await createPaymentRequest(
            sdkKey,
            {
              session_id: sdkKey.sessionAuthKey,
              channel_code: channelCode,
              channel_properties: channelProperties,
              save_payment_method: savePaymentMethod,
              customer: customerDetails,
            },
            null,
            null,
            abortController.signal,
          );
        } else {
          result = await createPaymentToken(
            sdkKey,
            {
              session_id: sdkKey.sessionAuthKey,
              channel_code: channelCode,
              channel_properties: channelProperties,
            },
            null,
            null,
            abortController.signal,
          );
        }
        break;
      }
      default: {
        throw new Error(`The session type ${sessionType} is not supported.`);
      }
    }
  }

  // payment requests may carry the customer; tokens never do. null -> undefined
  const customer =
    "payment_request_id" in result ? (result.customer ?? undefined) : undefined;

  return { paymentEntity: toPaymentEntity(result), customer };
}

function getMockActionType(bb: BlackboardType) {
  if (!bb.mock) return undefined;

  if (bb.channelProperties?.apple_pay) {
    // real applepay never has 3ds
    // mock applepay would, but it wouldn't work since the applepay modal would not hide to make room for the 3ds screen
    return undefined;
  }

  return bb.channel?._mock_action_type;
}
