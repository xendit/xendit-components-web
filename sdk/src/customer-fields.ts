import type {
  BffCustomerFieldMode,
  BffSettings,
  BffShippingAddressMode,
} from "./backend-types/settings";
import type { BffSessionMode } from "./backend-types/session";
import type { CreatePaymentRequestCustomer } from "./backend-types/customer";
import type { LocaleKey, LocalizedString } from "./localization";
import { getLoadedLibphonenumber } from "./libphonenumber-loader";
import {
  validateEmail,
  validatePhoneNumber,
  validatePostalCode,
} from "./validation";

export type CustomerFieldsConfig = {
  full_name: BffCustomerFieldMode;
  email: BffCustomerFieldMode;
  phone_number: BffCustomerFieldMode;
  shipping_address: BffShippingAddressMode;
};

export type CustomerFieldKey =
  | "given_names"
  | "surname"
  | "email"
  | "phone_number"
  | "street_line1"
  | "city"
  | "province_state"
  | "postal_code"
  | "country";

export type CustomerDetailsValues = Record<CustomerFieldKey, string>;

export const EMPTY_CUSTOMER_DETAILS_VALUES: CustomerDetailsValues = {
  given_names: "",
  surname: "",
  email: "",
  phone_number: "",
  street_line1: "",
  city: "",
  province_state: "",
  postal_code: "",
  country: "",
};

export type CustomerFieldPlanField = {
  key: CustomerFieldKey;
  span: 1 | 2;
  /** The field's effective mode, true when REQUIRED */
  required: boolean;
};

export type CustomerFieldPlanGroup = {
  groupKey: "name" | "email" | "phone_number" | "shipping_address";
  fields: CustomerFieldPlanField[];
};

export type CustomerDetailsPlan = {
  /** Customer fields are active, the session is PAYMENT_LINK and has no customer */
  active: boolean;
  /** In display order, already filtered */
  groups: CustomerFieldPlanGroup[];
};

const OPTIONAL_MODES: readonly string[] = ["OFF", "REQUIRED", "OPTIONAL"];
const SHIPPING_MODES: readonly string[] = ["OFF", "REQUIRED"];

function sanitizeMode<T extends string>(
  raw: unknown,
  allowed: readonly string[],
): T {
  return (typeof raw === "string" && allowed.includes(raw) ? raw : "OFF") as T;
}

/**
 * Converts the raw `customer_fields` setting into a config where every entry
 * is present and valid. Missing or out-of-set entries become "OFF".
 */
export function parseCustomerFieldsConfig(
  raw: BffSettings["customer_fields"] | null | undefined,
): CustomerFieldsConfig {
  const source: Record<string, unknown> =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    full_name: sanitizeMode<BffCustomerFieldMode>(
      source.full_name,
      OPTIONAL_MODES,
    ),
    email: sanitizeMode<BffCustomerFieldMode>(source.email, OPTIONAL_MODES),
    phone_number: sanitizeMode<BffCustomerFieldMode>(
      source.phone_number,
      OPTIONAL_MODES,
    ),
    shipping_address: sanitizeMode<BffShippingAddressMode>(
      source.shipping_address,
      SHIPPING_MODES,
    ),
  };
}

export function isCustomerFieldsActive(config: CustomerFieldsConfig): boolean {
  return (
    config.full_name !== "OFF" ||
    config.email !== "OFF" ||
    config.phone_number !== "OFF" ||
    config.shipping_address !== "OFF"
  );
}

/**
 * True iff the customer details form renders at least one field, ignoring the channel.
 * Single source of truth for `plan.active`.
 */
export function isCustomerDetailsFormActive(input: {
  sessionMode: BffSessionMode;
  hasCustomer: boolean;
  config: CustomerFieldsConfig;
}): boolean {
  return (
    input.sessionMode === "PAYMENT_LINK" &&
    !input.hasCustomer &&
    isCustomerFieldsActive(input.config)
  );
}

function isFilled(value: string): boolean {
  return value.trim().length > 0;
}

/**
 * True if the user entered a non-whitespace value in any field other than Given Names.
 */
export function isOtherFieldFilled(values: CustomerDetailsValues): boolean {
  return (Object.keys(values) as CustomerFieldKey[]).some(
    (key) => key !== "given_names" && isFilled(values[key] ?? ""),
  );
}

export function effectiveFullNameMode(input: {
  config: CustomerFieldsConfig;
  channelRequiresCustomerDetails: boolean;
  otherFieldFilled: boolean;
}): "REQUIRED" | "OPTIONAL" {
  const { config } = input;
  const required =
    config.full_name === "REQUIRED" ||
    input.channelRequiresCustomerDetails ||
    config.email === "REQUIRED" ||
    config.phone_number === "REQUIRED" ||
    config.shipping_address === "REQUIRED" ||
    input.otherFieldFilled;
  return required ? "REQUIRED" : "OPTIONAL";
}

export function buildCustomerFieldPlan(input: {
  sessionMode: BffSessionMode;
  hasCustomer: boolean;
  config: CustomerFieldsConfig;
  channelRequiresCustomerDetails: boolean;
  values: CustomerDetailsValues;
}): CustomerDetailsPlan {
  const { config } = input;
  if (
    !isCustomerDetailsFormActive({
      sessionMode: input.sessionMode,
      hasCustomer: input.hasCustomer,
      config,
    })
  ) {
    return { active: false, groups: [] };
  }

  const fullNameMode = effectiveFullNameMode({
    config,
    channelRequiresCustomerDetails: input.channelRequiresCustomerDetails,
    otherFieldFilled: isOtherFieldFilled(input.values),
  });

  const groups: CustomerFieldPlanGroup[] = [
    // name should be rendered by default regardless of its config, since it is required in customer object.
    {
      groupKey: "name",
      fields: [
        { key: "given_names", span: 1, required: fullNameMode === "REQUIRED" },
        { key: "surname", span: 1, required: false },
      ],
    },
  ];

  if (config.email !== "OFF") {
    groups.push({
      groupKey: "email",
      fields: [
        { key: "email", span: 2, required: config.email === "REQUIRED" },
      ],
    });
  }

  if (config.phone_number !== "OFF") {
    groups.push({
      groupKey: "phone_number",
      fields: [
        {
          key: "phone_number",
          span: 2,
          required: config.phone_number === "REQUIRED",
        },
      ],
    });
  }

  if (config.shipping_address === "REQUIRED") {
    groups.push({
      groupKey: "shipping_address",
      fields: (
        [
          "street_line1",
          "city",
          "province_state",
          "postal_code",
          "country",
        ] as const
      ).map((key) => ({ key, span: 2 as const, required: true })),
    });
  }

  return { active: true, groups };
}

/** Codes returned by libphonenumber's getCountries() that are not ISO 3166-1 alpha-2 */
export const NON_ISO_COUNTRY_CODES: ReadonlySet<string> = new Set([
  "AC",
  "TA",
  "XK",
]);

let isoCountryCodes: ReadonlySet<string> | undefined;

export function getIsoCountryCodes(): ReadonlySet<string> {
  if (!isoCountryCodes) {
    isoCountryCodes = new Set(
      getLoadedLibphonenumber()
        .getCountries()
        .filter((code) => !NON_ISO_COUNTRY_CODES.has(code)),
    );
  }
  return isoCountryCodes;
}

export function validateCountryCode(
  value: string,
): LocaleKey | LocalizedString | undefined {
  return getIsoCountryCodes().has(value)
    ? undefined
    : { localeKey: "validation.generic_invalid" };
}

export function validateCustomerField(
  key: CustomerFieldKey,
  value: string,
  required: boolean,
): LocaleKey | LocalizedString | undefined {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return required ? { localeKey: "validation.required" } : undefined;
  }
  switch (key) {
    case "email":
      return validateEmail(trimmed);
    case "phone_number":
      return validatePhoneNumber(trimmed);
    case "postal_code":
      return validatePostalCode(trimmed);
    case "country":
      return validateCountryCode(trimmed);
    default:
      return undefined;
  }
}

export function allCustomerFieldsValid(
  plan: CustomerDetailsPlan,
  values: CustomerDetailsValues,
): boolean {
  return plan.groups.every((group) =>
    group.fields.every(
      (field) =>
        validateCustomerField(
          field.key,
          values[field.key] ?? "",
          field.required,
        ) === undefined,
    ),
  );
}

function toE164(value: string): string {
  const trimmed = value.trim();
  try {
    const parsed =
      getLoadedLibphonenumber().parsePhoneNumberFromString(trimmed);
    return parsed?.number ?? trimmed;
  } catch {
    return trimmed;
  }
}

export function mapCustomerDetailsToPayload(
  plan: CustomerDetailsPlan,
  values: CustomerDetailsValues,
): CreatePaymentRequestCustomer | undefined {
  if (!plan.active) return undefined;

  const rendered = new Set<CustomerFieldKey>(
    plan.groups.flatMap((group) => group.fields.map((field) => field.key)),
  );
  const get = (key: CustomerFieldKey) => (values[key] ?? "").trim();

  if (![...rendered].some((key) => get(key).length > 0)) return undefined;

  const givenNames = get("given_names");
  if (!givenNames) return undefined;
  const customer: CreatePaymentRequestCustomer = {
    individual_detail: { given_names: givenNames },
  };

  if (rendered.has("surname") && get("surname")) {
    customer.individual_detail.surname = get("surname");
  }
  if (rendered.has("email") && get("email")) {
    customer.email = get("email");
  }
  if (rendered.has("phone_number") && get("phone_number")) {
    customer.phone_number = toE164(values.phone_number);
  }
  if (rendered.has("street_line1")) {
    customer.addresses = [
      {
        country: get("country"),
        street_line1: get("street_line1"),
        city: get("city"),
        province_state: get("province_state"),
        postal_code: get("postal_code"),
      },
    ];
  }

  return customer;
}
