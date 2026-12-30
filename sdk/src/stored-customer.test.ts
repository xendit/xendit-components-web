import { describe, expect, it } from "vitest";
import { XenditComponentsTest } from "./public-sdk";
import { InternalUpdateWorldState } from "./private-event-types";
import { assert } from "./utils";
import { internal } from "./internal";
import { waitForEvent } from "../test-feature-level/utils";
import { BffCustomer } from "./backend-types/customer";
import {
  buildCustomerFieldPlan,
  EMPTY_CUSTOMER_DETAILS_VALUES,
  mapCustomerDetailsToPayload,
  parseCustomerFieldsConfig,
} from "./customer-fields";

const createdCustomer: BffCustomer = {
  id: "cust-created",
  type: "INDIVIDUAL",
  email: "ada@example.com",
  mobile_number: null,
  phone_number: null,
  business_detail: null,
  individual_detail: { given_names: "Ada", surname: "Lovelace" },
};

async function initPaymentLinkSdk() {
  const sdk: XenditComponentsTest = new XenditComponentsTest({});
  await waitForEvent(sdk, "init");
  sdk.assertInitialized();
  // a payment link session without a customer, with the mock customer_fields settings
  sdk.dispatchEvent(
    new InternalUpdateWorldState({
      session: { ...sdk[internal].worldState!.session, mode: "PAYMENT_LINK" },
      customer: null,
    }),
  );
  return sdk;
}

function planFor(sdk: XenditComponentsTest) {
  const world = sdk[internal].worldState;
  assert<unknown>(world);
  return buildCustomerFieldPlan({
    sessionMode: world.session.mode,
    hasCustomer: !!world.customer,
    config: parseCustomerFieldsConfig(world.settings?.customer_fields),
    channelRequiresCustomerDetails: true,
    values: EMPTY_CUSTOMER_DETAILS_VALUES,
  });
}

describe("stored customer in the world state (requirements 13.2, 13.3, 13.6)", () => {
  it("returns the stored customer from getCustomer() through the public mapping", async () => {
    const sdk = await initPaymentLinkSdk();
    expect(sdk.getCustomer()).toBeNull();

    sdk.dispatchEvent(
      new InternalUpdateWorldState({ customer: createdCustomer }),
    );

    expect(sdk.getCustomer()).toEqual({
      id: "cust-created",
      type: "INDIVIDUAL",
      email: "ada@example.com",
      mobileNumber: undefined,
      phoneNumber: undefined,
      individualDetail: { givenNames: "Ada", surname: "Lovelace" },
    });
  });

  it("leaves the existing customer unchanged when the update has no customer", async () => {
    const sdk = await initPaymentLinkSdk();
    sdk.dispatchEvent(
      new InternalUpdateWorldState({ customer: createdCustomer }),
    );

    sdk.dispatchEvent(new InternalUpdateWorldState({ customer: undefined }));
    expect(sdk.getCustomer()?.id).toBe("cust-created");

    // an update that does not mention the customer at all (payment tokens)
    sdk.dispatchEvent(
      new InternalUpdateWorldState({ sessionTokenRequestId: "x" }),
    );
    expect(sdk.getCustomer()?.id).toBe("cust-created");
  });

  it("stops rendering the form and the legacy field once the customer is stored", async () => {
    const sdk = await initPaymentLinkSdk();
    expect(sdk.isCustomerDetailsFormRequired()).toBe(true);
    expect(planFor(sdk).active).toBe(true);

    sdk.dispatchEvent(
      new InternalUpdateWorldState({ customer: createdCustomer }),
    );

    expect(sdk.isCustomerDetailsFormRequired()).toBe(false);
    const plan = planFor(sdk);
    expect(plan.active).toBe(false);
    expect(plan.groups).toHaveLength(0);
    // the next submission sends no customer (the legacy field is hidden by ChannelRoot, see channel-root.test.tsx)
    expect(
      mapCustomerDetailsToPayload(plan, {
        ...EMPTY_CUSTOMER_DETAILS_VALUES,
        given_names: "Ada",
      }),
    ).toBeUndefined();
  });
});
