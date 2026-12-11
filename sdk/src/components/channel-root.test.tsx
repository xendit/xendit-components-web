import { afterEach, describe, expect, it, vi } from "vitest";
import { screen } from "@testing-library/dom";
import { render } from "preact";
import { ChannelRoot } from "./channel-root";
import { internal } from "../internal";
import { BffChannel } from "../backend-types/channel";
import { ChannelComponentData } from "../public-sdk";

const sessionState: {
  mode: string;
  customer: unknown;
  customerFields: unknown;
} = { mode: "PAYMENT_LINK", customer: undefined, customerFields: undefined };

vi.mock("./session-provider", () => ({
  useSession: () => ({ mode: sessionState.mode }),
  useCustomer: () => sessionState.customer,
  useSdk: () => ({
    t: (key: string) => key,
    dispatchEvent: () => true,
    [internal]: {
      worldState: {
        settings: { customer_fields: sessionState.customerFields },
      },
    },
  }),
}));

vi.mock("./channel-form", () => ({ default: () => null }));
vi.mock("./customer-form", () => ({
  CustomerForm: () => <div>legacy-given-names-field</div>,
}));

const channel = {
  channel_code: "MOCK_CHANNEL",
  requires_customer_details: true,
  form: [],
  instructions: ["step one"],
} as unknown as BffChannel;

function renderRoot() {
  render(
    <ChannelRoot
      channelOrPair={[channel]}
      channelData={{} as ChannelComponentData}
      savePaymentMethod={false}
      formRef={{ current: null }}
      customerDetailsFormRef={{ current: null }}
    />,
    document.body,
  );
}

function setSession(
  mode: string,
  customerFields: unknown,
  customer: unknown = undefined,
) {
  sessionState.mode = mode;
  sessionState.customerFields = customerFields;
  sessionState.customer = customer;
}

afterEach(() => {
  render(null, document.body);
});

describe("ChannelRoot legacy Given Names field", () => {
  it("shows the legacy field when customer_fields is absent (5.9)", () => {
    setSession("PAYMENT_LINK", undefined);
    renderRoot();
    expect(screen.getByText("legacy-given-names-field")).toBeInTheDocument();
  });

  it("shows the legacy field when every customer_fields entry is OFF (5.9)", () => {
    setSession("PAYMENT_LINK", {
      full_name: "OFF",
      email: "OFF",
      phone_number: "OFF",
      shipping_address: "OFF",
    });
    renderRoot();
    expect(screen.getByText("legacy-given-names-field")).toBeInTheDocument();
  });

  it("omits the legacy field when the customer details form is active (5.10)", () => {
    setSession("PAYMENT_LINK", { full_name: "OPTIONAL" });
    renderRoot();
    expect(
      screen.queryByText("legacy-given-names-field"),
    ).not.toBeInTheDocument();
  });

  it("shows the legacy field on non PAYMENT_LINK sessions even if configured (5.11)", () => {
    setSession("COMPONENTS", { full_name: "REQUIRED" });
    renderRoot();
    expect(screen.getByText("legacy-given-names-field")).toBeInTheDocument();
  });

  it("omits the legacy field when the session has a customer", () => {
    setSession("PAYMENT_LINK", undefined, { id: "cust-1" });
    renderRoot();
    expect(
      screen.queryByText("legacy-given-names-field"),
    ).not.toBeInTheDocument();
  });
});
