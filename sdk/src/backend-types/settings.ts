export type BffCustomerFieldMode = "OFF" | "REQUIRED" | "OPTIONAL";
export type BffShippingAddressMode = "OFF" | "REQUIRED";

export type BffSettings = {
  customer_fields?: {
    full_name?: BffCustomerFieldMode;
    email?: BffCustomerFieldMode;
    phone_number?: BffCustomerFieldMode;
    shipping_address?: BffShippingAddressMode;
  };
  branding: {
    brand_colour: string | null;
  };
  privacy_policy_url: string | null;
  terms_and_conditions_url: string | null;
};
