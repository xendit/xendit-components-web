import { ChannelProperties } from "./backend-types/channel";
import type { CustomerDetailsValues } from "./customer-fields";

/**
 * @public
 */
export type XenditEventMap = {
  init: XenditInitEvent;

  "submission-ready": XenditReadyEvent;
  "submission-not-ready": XenditReadyEvent;

  "submission-begin": XenditSubmissionBeginEvent;
  "submission-resume": XenditSubmissionResumeEvent;
  "submission-end": XenditSubmissionEndEvent;

  "action-begin": XenditActionBeginEvent;
  "action-end": XenditActionEndEvent;

  "will-redirect": XenditWillRedirectEvent;

  "session-complete": XenditSessionCompleteEvent;
  "session-expired-or-canceled": XenditSessionExpiredOrCanceledEvent;
  "session-pending": XenditSessionPendingEvent;
  "session-not-pending": XenditSessionNotPendingEvent;

  "payment-request-created": XenditPaymentRequestCreatedEvent;
  "payment-request-discarded": XenditPaymentRequestDiscardedEvent;
  "payment-token-created": XenditPaymentTokenCreatedEvent;
  "payment-token-discarded": XenditPaymentTokenDiscardedEvent;

  "fatal-error": XenditFatalErrorEvent;

  "card-bin-changed": XenditCardBinChangedEvent;
  "channel-properties-changed": XenditChannelPropertiesChangedEvent;
  "current-channel-changed": XenditCurrentChannelChangedEvent;
  "will-save-payment-method": XenditWillSavePaymentMethodEvent;
  "customer-details-changed": XenditCustomerDetailsChangedEvent;
};

/**
 * @public
 */
export type XenditEventListener<
  T extends Event | XenditEventMap[keyof XenditEventMap],
> = ((event: T) => void) | null;

/**
 * @public
 * Event fired when the Session is loaded.
 */
export class XenditInitEvent extends Event {
  static type = "init" as const;

  constructor() {
    super(XenditInitEvent.type, {});
  }
}

/**
 * @public
 * Event fired when the SDK fails in an unrecoverable way.
 */
export class XenditFatalErrorEvent extends Event {
  static type = "fatal-error" as const;

  constructor(
    /**
     * A detailed error message for developers. Don't show this to users.
     */
    public message: string,
    /**
     * An error message to show to the user. A title and 1-2 lines of localized text.
     */
    public userErrorMessage?: string[],
  ) {
    super(XenditFatalErrorEvent.type, {});
  }
}

/**
 * @public
 * Fired whenever the channel's properties change.
 */
export class XenditChannelPropertiesChangedEvent extends Event {
  static type = "channel-properties-changed" as const;

  constructor(
    public channelCode: string,
    public channelProperties: ChannelProperties,
  ) {
    super(XenditChannelPropertiesChangedEvent.type, {});
  }
}

/**
 * @public
 * Fired whenever the current channel changes. `channelCode` is null when the current channel is cleared.
 */
export class XenditCurrentChannelChangedEvent extends Event {
  static type = "current-channel-changed" as const;

  constructor(public channelCode: string | null) {
    super(XenditCurrentChannelChangedEvent.type, {});
  }
}

/**
 * @public
 * Fired whenever `willSavePaymentMethod` changes. True if the payment method will be saved on submission, false otherwise.
 */
export class XenditWillSavePaymentMethodEvent extends Event {
  static type = "will-save-payment-method" as const;

  constructor(public willSavePaymentMethod: boolean) {
    super(XenditWillSavePaymentMethodEvent.type, {});
  }
}

/**
 * @public
 * Fired whenever a value in the customer details form changes. Contains all current values.
 */
export class XenditCustomerDetailsChangedEvent extends Event {
  static type = "customer-details-changed" as const;

  constructor(public values: CustomerDetailsValues) {
    super(XenditCustomerDetailsChangedEvent.type, {});
  }
}

/**
 * @public
 * Event fired when the SDK is ready to submit.
 */
export class XenditReadyEvent extends Event {
  static type = "submission-ready" as const;

  constructor(public channelCode: string) {
    super(XenditReadyEvent.type, {});
  }
}

/**
 * @public
 * Event fired when the SDK is not ready to submit.
 */
export class XenditNotReadyEvent extends Event {
  static type = "submission-not-ready" as const;

  constructor() {
    super(XenditNotReadyEvent.type, {});
  }
}

/**
 * @public
 * Event fired after submission begins.
 */
export class XenditSubmissionBeginEvent extends Event {
  static type = "submission-begin" as const;

  constructor() {
    super(XenditSubmissionBeginEvent.type, {});
  }
}

/**
 * @public
 * Event fired when the SDK resumes a previous payment attempt after the user
 * returns to your `return_url` following a redirect.
 * 
 * This is similar to the `submission-begin` event, and the normal flow follows from
 * there, e.g. `session-complete` to indicate a successful payment or `submission-end` to
 * indicate a failure. Error messages can be retrieved from `submission-end` as usual.
 
 */
export class XenditSubmissionResumeEvent extends Event {
  static type = "submission-resume" as const;

  constructor() {
    super(XenditSubmissionResumeEvent.type, {});
  }
}

/**
 * @public
 * Event fired when a submission is complete or fails. Submission encompasses creation of a
 * payment request or payment token, and any actions the user needs to complete.
 *
 * Includes details about why the submission ended, and error messages if applicable.
 */
export class XenditSubmissionEndEvent extends Event {
  static type = "submission-end" as const;

  constructor(
    /**
     * The reason why the submission ended.
     */
    public reason: string,
    /**
     * An error message to show to the user. A title and 1-2 lines of localized text.
     */
    public userErrorMessage?: string[],
    /**
     * A detailed error message for developers.
     */
    public developerErrorMessage?: {
      /**
       * The type of error.
       * - NETWORK_ERROR: A network error occurred while creating the payment request or payment token.
       * - ERROR: Failed to created a payment request or payment token.
       * - FAILURE: A payment request or payment token transitioned to a failure state.
       */
      type: "NETWORK_ERROR" | "ERROR" | "FAILURE";
      /**
       * The code associated with the error.
       */
      code: string;
    },
  ) {
    super(XenditSubmissionEndEvent.type, {});
  }
}

/**
 * @public
 * Event sometimes fired after submission, if an action is required.
 */
export class XenditActionBeginEvent extends Event {
  static type = "action-begin" as const;

  constructor() {
    super(XenditActionBeginEvent.type, {});
  }
}

/**
 * @public
 * Event fired when an action ends, success or fail.
 */
export class XenditActionEndEvent extends Event {
  static type = "action-end" as const;

  constructor() {
    super(XenditActionEndEvent.type, {});
  }
}

/**
 * @public
 * Event fired when the a redirect action is about to happen.
 */
export class XenditWillRedirectEvent extends Event {
  static type = "will-redirect" as const;

  constructor(public url: string) {
    super(XenditWillRedirectEvent.type, {});
  }
}

/**
 * @public
 * Event fired when the session is complete, meaning the payment has been processed
 * or the token has been created.
 */
export class XenditSessionCompleteEvent extends Event {
  static type = "session-complete" as const;

  constructor(
    /**
     * The channel code that the user used to complete the session.
     * Null if the channel code is unknown.
     */
    public succeededChannel: string | null,
  ) {
    super(XenditSessionCompleteEvent.type, {});
  }
}

/**
 * @public
 * Event fired when the session has failed, meaning expired or cancelled.
 */
export class XenditSessionExpiredOrCanceledEvent extends Event {
  static type = "session-expired-or-canceled" as const;

  constructor() {
    super(XenditSessionExpiredOrCanceledEvent.type, {});
  }
}

/**
 * @public
 * Event fired when the session is pending.
 */
export class XenditSessionPendingEvent extends Event {
  static type = "session-pending" as const;

  constructor() {
    super(XenditSessionPendingEvent.type, {});
  }
}

/**
 * @public
 * Event fired when the session is no longer pending.
 */
export class XenditSessionNotPendingEvent extends Event {
  static type = "session-not-pending" as const;

  constructor() {
    super(XenditSessionNotPendingEvent.type, {});
  }
}

/**
 * @public
 */
export class XenditPaymentRequestCreatedEvent extends Event {
  static type = "payment-request-created" as const;

  constructor(public paymentRequestId: string) {
    super(XenditPaymentRequestCreatedEvent.type, {});
  }
}

/**
 * @public
 * If using CARDS, fired whenever the BIN changes. This will be either a 6 or 8 digit string depending on the detected card brand.
 */
export class XenditCardBinChangedEvent extends Event {
  static type = "card-bin-changed" as const;

  constructor(
    public channelCode: string,
    public bin: string,
    public schemes: string[],
    public countryCodes: string[],
  ) {
    super(XenditCardBinChangedEvent.type, {});
  }
}

/**
 * @public
 */
export class XenditPaymentTokenCreatedEvent extends Event {
  static type = "payment-token-created" as const;

  constructor(public paymentTokenId: string) {
    super(XenditPaymentTokenCreatedEvent.type, {});
  }
}

/**
 * @public
 */
export class XenditPaymentRequestDiscardedEvent extends Event {
  static type = "payment-request-discarded" as const;

  constructor(public paymentRequestId: string) {
    super(XenditPaymentRequestDiscardedEvent.type, {});
  }
}

/**
 * @public
 */
export class XenditPaymentTokenDiscardedEvent extends Event {
  static type = "payment-token-discarded" as const;

  constructor(public paymentTokenId: string) {
    super(XenditPaymentTokenDiscardedEvent.type, {});
  }
}
