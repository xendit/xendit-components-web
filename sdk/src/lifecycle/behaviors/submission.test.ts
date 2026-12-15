import { beforeEach, describe, expect, it, vi } from "vitest";
import { SubmissionBehavior } from "./submission";
import { BlackboardType } from "../behavior-tree";
import { InternalBehaviorTreeUpdateEvent } from "../../private-event-types";
import { createPaymentRequest } from "../../api";
import { NetworkError } from "../../networking";
import { CustomerDetailsValues } from "../../customer-fields";
import { EMPTY_CUSTOMER_DETAILS_VALUES } from "../../customer-fields";

vi.mock("../../api", () => ({
  createPaymentRequest: vi.fn(),
  createPaymentToken: vi.fn(),
}));

const createPaymentRequestMock = vi.mocked(createPaymentRequest);

const formValues: CustomerDetailsValues = {
  ...EMPTY_CUSTOMER_DETAILS_VALUES,
  given_names: "  Ada ",
  surname: "Lovelace",
  email: "ada@example.com",
};

type Overrides = {
  sessionMode?: string;
  sessionType?: string;
  customer?: unknown;
  customerFields?: unknown;
  requiresCustomerDetails?: boolean;
  submissionRequested?: "normal" | "oneclick";
  channelDataCustomerDetails?: { given_names: string };
  values?: CustomerDetailsValues;
};

function buildBlackboard(events: Event[], o: Overrides = {}): BlackboardType {
  return {
    mock: false,
    sdkKey: { sessionAuthKey: "session-key" },
    submissionRequested: o.submissionRequested ?? "normal",
    world: {
      session: {
        mode: o.sessionMode ?? "PAYMENT_LINK",
        session_type: o.sessionType ?? "PAY",
        allow_save_payment_method: "DISABLED",
        subscription: { require_payment_to_activate: true },
      },
      customer: o.customer ?? null,
      settings: { customer_fields: o.customerFields },
    },
    channel: {
      channel_code: "MOCK_CHANNEL",
      requires_customer_details: o.requiresCustomerDetails ?? false,
    },
    channelProperties: {},
    channelData: o.channelDataCustomerDetails
      ? { customerDetails: o.channelDataCustomerDetails }
      : undefined,
    customerDetailsFormValues: o.values ?? formValues,
    instantSubmissionError: null,
    telemetry: {
      append: vi.fn(),
      appendAndPushScope: vi.fn(),
      popScope: vi.fn(),
    },
    dispatchEvent: (event: Event) => {
      events.push(event);
      return true;
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any;
}

const pendingResponse = {
  payment_request_id: "pr-1",
  status: "PENDING",
  channel_code: "MOCK_CHANNEL",
  actions: [],
  session_token_request_id: "str-1",
};

async function submitAndGetPayload(bb: BlackboardType) {
  createPaymentRequestMock.mockResolvedValueOnce(pendingResponse as never);
  new SubmissionBehavior(bb).enter();
  expect(createPaymentRequestMock).toHaveBeenCalledTimes(1);
  return createPaymentRequestMock.mock.calls[0][1];
}

const ACTIVE_CONFIG = { full_name: "REQUIRED", email: "OPTIONAL" };

beforeEach(() => {
  createPaymentRequestMock.mockReset();
});

describe("submission customer payload source (requirements 5.13, 5.14)", () => {
  it("sends the form customer and no legacy given_names when the form is active", async () => {
    const payload = await submitAndGetPayload(
      buildBlackboard([], {
        customerFields: ACTIVE_CONFIG,
        requiresCustomerDetails: true,
        channelDataCustomerDetails: { given_names: "Legacy Name" },
      }),
    );
    expect(payload.customer).toEqual({
      individual_detail: { given_names: "Ada", surname: "Lovelace" },
      email: "ada@example.com",
    });
    expect(JSON.stringify(payload)).not.toContain("Legacy Name");
  });

  it("sends the legacy given_names when the form is inactive (5.14)", async () => {
    const payload = await submitAndGetPayload(
      buildBlackboard([], {
        customerFields: { full_name: "OFF", email: "OFF" },
        requiresCustomerDetails: true,
        channelDataCustomerDetails: { given_names: "Legacy Name" },
      }),
    );
    expect(payload.customer).toEqual({ given_names: "Legacy Name" });
  });

  it("falls back to empty legacy given_names when customer_fields is absent", async () => {
    const payload = await submitAndGetPayload(
      buildBlackboard([], { requiresCustomerDetails: true }),
    );
    expect(payload.customer).toEqual({ given_names: "" });
  });
});

describe("submission customer payload gating (requirements 1.7, 4.3, 5.11)", () => {
  it("uses the legacy path on non PAYMENT_LINK sessions", async () => {
    const payload = await submitAndGetPayload(
      buildBlackboard([], {
        sessionMode: "COMPONENTS",
        customerFields: ACTIVE_CONFIG,
        requiresCustomerDetails: true,
        channelDataCustomerDetails: { given_names: "Legacy Name" },
      }),
    );
    expect(payload.customer).toEqual({ given_names: "Legacy Name" });
  });

  it("omits the customer when the channel does not require details on non PAYMENT_LINK", async () => {
    const payload = await submitAndGetPayload(
      buildBlackboard([], {
        sessionMode: "COMPONENTS",
        customerFields: ACTIVE_CONFIG,
      }),
    );
    expect(payload.customer).toBeUndefined();
  });

  it("omits the customer when the session already has one", async () => {
    const payload = await submitAndGetPayload(
      buildBlackboard([], {
        customer: { id: "cust-1" },
        customerFields: ACTIVE_CONFIG,
        requiresCustomerDetails: true,
      }),
    );
    expect(payload.customer).toBeUndefined();
  });

  it("omits the customer when every rendered field is empty (7.8)", async () => {
    const payload = await submitAndGetPayload(
      buildBlackboard([], {
        customerFields: { full_name: "OPTIONAL" },
        values: EMPTY_CUSTOMER_DETAILS_VALUES,
      }),
    );
    expect(payload.customer).toBeUndefined();
  });
});

describe("submission customer payload per submission kind (7.9, 7.10)", () => {
  it("maps the same way for a SUBSCRIPTION that creates a payment request", async () => {
    const payload = await submitAndGetPayload(
      buildBlackboard([], {
        sessionType: "SUBSCRIPTION",
        customerFields: ACTIVE_CONFIG,
      }),
    );
    expect(payload.customer).toMatchObject({
      individual_detail: { given_names: "Ada" },
    });
  });

  it("uses the current form values for one-click submissions", async () => {
    const bb = buildBlackboard([], {
      submissionRequested: "oneclick",
      customerFields: ACTIVE_CONFIG,
    });
    // the user edits the form before the one-click submission starts
    bb.customerDetailsFormValues = {
      ...EMPTY_CUSTOMER_DETAILS_VALUES,
      given_names: "Grace",
    };
    const payload = await submitAndGetPayload(bb);
    expect(payload.customer).toEqual({
      individual_detail: { given_names: "Grace" },
    });
  });
});

describe("submission failure (requirement 8.2)", () => {
  it("retains the entered values and ends the submission", async () => {
    const events: Event[] = [];
    const bb = buildBlackboard(events, { customerFields: ACTIVE_CONFIG });
    const valuesBefore = { ...bb.customerDetailsFormValues };
    vi.spyOn(console, "error").mockImplementation(() => {});
    createPaymentRequestMock.mockRejectedValueOnce(new Error("boom"));

    new SubmissionBehavior(bb).enter();
    await vi.waitFor(() => {
      expect(
        events.some((e) => e instanceof InternalBehaviorTreeUpdateEvent),
      ).toBe(true);
    });

    expect(bb.submissionRequested).toBe(false);
    expect(bb.customerDetailsFormValues).toEqual(valuesBefore);
  });

  it("retains the entered values after a network error", async () => {
    const events: Event[] = [];
    const bb = buildBlackboard(events, { customerFields: ACTIVE_CONFIG });
    const valuesBefore = { ...bb.customerDetailsFormValues };
    vi.spyOn(console, "error").mockImplementation(() => {});
    createPaymentRequestMock.mockRejectedValueOnce(
      new NetworkError({
        error_code: "SERVER_ERROR",
        error_content: { title: "x" },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
      } as any),
    );

    new SubmissionBehavior(bb).enter();
    await vi.waitFor(() => {
      expect(bb.submissionRequested).toBe(false);
    });

    expect(bb.customerDetailsFormValues).toEqual(valuesBefore);
  });
});
