import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { render } from "preact";
import { useCountriesAsDropdownOptions } from "./field-country";
import { getLibphonenumber } from "../libphonenumber-loader";
import { getIsoCountryCodes } from "../customer-fields";

const NON_ISO = ["AC", "TA", "XK"];

function optionCodes(allowedCountryCodes?: ReadonlySet<string>): string[] {
  let codes: string[] = [];
  const Probe = () => {
    codes = useCountriesAsDropdownOptions(allowedCountryCodes).map(
      (o) => o.value,
    );
    return null;
  };
  render(<Probe />, document.body);
  return codes;
}

beforeAll(async () => {
  await getLibphonenumber();
});

afterEach(() => {
  render(null, document.body);
});

describe("useCountriesAsDropdownOptions", () => {
  it("customer form options (ISO filter) exclude AC, TA and XK", () => {
    const codes = optionCodes(getIsoCountryCodes());
    expect(codes.length).toBeGreaterThan(200);
    expect(codes).toContain("US");
    for (const code of NON_ISO) expect(codes).not.toContain(code);
  });

  it("channel form options (no filter) are unchanged and include AC, TA and XK", () => {
    const codes = optionCodes();
    for (const code of NON_ISO) expect(codes).toContain(code);
    expect(codes.length).toBe(getIsoCountryCodes().size + NON_ISO.length);
  });
});
