export type BffCustomerType = "INDIVIDUAL" | "BUSINESS";

// TODO: backend doens't return all fields, expose all fields when available
export type BffCustomer = {
  id: string;
  type: BffCustomerType;
  email: string | null;
  mobile_number: string | null;
  phone_number: string | null;
  business_detail: {
    business_name: string;
  } | null;
  individual_detail: {
    given_names: string;
    surname: string | null;
  } | null;
};

export type CustomerDetails = {
  given_names: string;
};

export type CreatePaymentRequestCustomer = {
  individual_detail: {
    given_names: string;
    surname?: string;
  };
  email?: string;
  phone_number?: string;
  addresses?: {
    country: string;
    street_line1: string;
    city: string;
    province_state: string;
    postal_code: string;
  }[];
};
