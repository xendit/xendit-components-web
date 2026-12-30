import { afterEach, describe, expect, it } from "vitest";
import { XenditComponentsTest } from "../src";
import { waitForEvent } from "./utils";
import { assert } from "../src/utils";
import { internal } from "../src/internal";
import { screen } from "@testing-library/dom";
import userEvent from "@testing-library/user-event";

afterEach(() => {
  document.body.replaceChildren();
});

async function renderDisabledFieldChannel() {
  const sdk = new XenditComponentsTest({});
  await waitForEvent(sdk, "init");

  const ch = sdk.getActiveChannels({ filter: "UI_DISABLED_FIELD_TEST" })[0];
  assert(ch);
  document.body.appendChild(sdk.createChannelComponent(ch));

  const channelProperties = () =>
    sdk[internal].liveComponents.paymentChannels.get("UI_DISABLED_FIELD_TEST")
      ?.channelProperties;

  return { sdk, channelProperties };
}

describe("channel component disabled field", () => {
  it("should render a disabled text field as read-only with its initial value", async () => {
    await renderDisabledFieldChannel();

    const input = screen.getByLabelText("Payer Name");
    expect(input).toHaveValue("John Doe");
    expect(input).toHaveAttribute("readonly");
    // read-only, not disabled, so the value is still submitted
    expect(input).not.toBeDisabled();
    // but it behaves like a disabled field: not focusable, announced as disabled
    expect(input).toHaveAttribute("tabindex", "-1");
    expect(input).toHaveAttribute("aria-disabled", "true");
  });

  it("should skip a disabled text field when tabbing", async () => {
    await renderDisabledFieldChannel();

    await userEvent.tab();

    expect(screen.getByLabelText("Payer Name")).not.toHaveFocus();
    expect(screen.getByLabelText("Editable Text")).toHaveFocus();
  });

  it("should not allow editing a disabled text field", async () => {
    const { channelProperties } = await renderDisabledFieldChannel();

    const input = screen.getByLabelText("Payer Name");
    await userEvent.click(input);
    await userEvent.type(input, " Smith");

    expect(input).toHaveValue("John Doe");
    expect(channelProperties()).toMatchObject({ payer_name: "John Doe" });
  });

  it("should include the disabled field's value in channel properties", async () => {
    const { channelProperties } = await renderDisabledFieldChannel();

    expect(channelProperties()).toEqual({
      payer_name: "John Doe",
      editable_text: "",
    });
  });

  it("should keep fields without disabled editable", async () => {
    const { channelProperties } = await renderDisabledFieldChannel();

    const input = screen.getByLabelText("Editable Text");
    expect(input).not.toHaveAttribute("readonly");

    await userEvent.type(input, "hello");

    expect(input).toHaveValue("hello");
    expect(channelProperties()).toEqual({
      payer_name: "John Doe",
      editable_text: "hello",
    });
  });
});
