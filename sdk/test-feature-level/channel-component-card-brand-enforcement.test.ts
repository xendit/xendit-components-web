import { afterEach, describe, expect, it } from "vitest";
import { XenditComponentsTest } from "../src";
import { waitForEvent, Writable } from "./utils";
import { screen, waitFor } from "@testing-library/dom";
import { assert, sleep } from "../src/utils";
import { IframeEvent } from "../../shared/types";

afterEach(() => {
  document.body.replaceChildren();
});

function cardInfoFakeCiphertext(schemes: string[], bin?: string): string {
  return btoa(
    JSON.stringify({
      schemes,
      country_codes: ["ID"],
      require_billing_information: false,
      bin: bin ?? null,
    }),
  );
}

function fireIframeEvent(iframe: HTMLIFrameElement, data: IframeEvent) {
  const event = new Event("message") as Writable<MessageEvent>;
  event.source = iframe.contentWindow;
  event.origin = "https://xendit-secure-iframe";
  event.data = data;
  window.dispatchEvent(event);
}

async function typeCardNumber(
  iframe: HTMLIFrameElement,
  schemes: string[],
  bin?: string,
) {
  fireIframeEvent(iframe, {
    type: "xendit-iframe-change",
    empty: false,
    valid: false,
    encrypted: [{ iv: "IV", value: cardInfoFakeCiphertext(schemes, bin) }],
    validationErrorCodes: [],
  });
  await sleep(300); // CardInfoBehavior debounce
}

// mount a standalone card channel component (not via picker) and return its
// iframe once ready
async function mountCardComponent() {
  const sdk = new XenditComponentsTest({
    componentsSdkKey: "test-client-key",
  });

  await waitForEvent(sdk, "init");

  const ch = sdk.getActiveChannels({ filter: "CARDS" })[0];
  assert(ch);
  document.body.appendChild(sdk.createChannelComponent(ch));

  const cardNumberInput = await waitFor(() => {
    const input = document.querySelector<HTMLInputElement>(
      "input[name='card_details.card_number']",
    );
    assert(input);
    return input;
  });

  const iframe = cardNumberInput.parentElement?.querySelector("iframe");
  assert(iframe);

  fireIframeEvent(iframe, {
    type: "xendit-iframe-ready",
    ecdhPublicKey: "PUBLICKEY",
  });
  await sleep(1);

  return { sdk, iframe };
}

// The CARDS test channel has:
//   brands: [VISA, MASTERCARD, JCB] (with logo_url, used for display)
//   brands_enforced: [VISA, MASTERCARD, JCB, MAESTRO] (without logo_url, used for validation)
//
// This means MAESTRO is allowed for validation but has no logo displayed.

describe("card brand enforcement", () => {
  it("allows a card scheme that is in brands_enforced but not in brands (MAESTRO)", async () => {
    const { sdk, iframe } = await mountCardComponent();

    // MAESTRO is in brands_enforced but not in brands
    await typeCardNumber(iframe, ["MAESTRO"], "50000000");

    // trigger validation
    sdk.showValidationErrors();
    await Promise.resolve();

    // the channel should be valid because MAESTRO is in brands_enforced
    expect(
      screen.queryByText("This card brand is not accepted."),
    ).not.toBeInTheDocument();
  });

  it("rejects a card scheme that is in neither brands nor brands_enforced (DISCOVER)", async () => {
    const { sdk, iframe } = await mountCardComponent();

    // DISCOVER is not in either list
    await typeCardNumber(iframe, ["DISCOVER"], "60110000");

    // trigger validation
    sdk.showValidationErrors();
    await Promise.resolve();

    expect(
      screen.queryByText("This card brand is not accepted."),
    ).toBeInTheDocument();
  });

  it("allows a card scheme that is in both brands and brands_enforced (VISA)", async () => {
    const { sdk, iframe } = await mountCardComponent();

    // VISA is in both lists
    await typeCardNumber(iframe, ["VISA"], "42345678");

    // trigger validation
    sdk.showValidationErrors();
    await Promise.resolve();

    expect(
      screen.queryByText("This card brand is not accepted."),
    ).not.toBeInTheDocument();
  });
});
