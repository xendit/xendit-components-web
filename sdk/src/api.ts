import { ChannelProperties } from "./backend-types/channel";
import { BffPollResponse, BffResponse } from "./backend-types/common";
import {
  BffPaymentRequest,
  BffPaymentToken,
} from "./backend-types/payment-entity";
import { BffCardDetails } from "./backend-types/card-details";
import { buildEndpointUrl, endpoint } from "./networking";
import { ParsedSdkKey } from "./utils";
import { BffPaymentOptions } from "./backend-types/payment-options";
import {
  CreatePaymentRequestCustomer,
  CustomerDetails,
} from "./backend-types/customer";
import { BffDigitalWallets } from "./backend-types/digital-wallets";

/**
 * Initialization method, returns session, customer, business, and channels.
 * With a token_request_id (on resume), also returns that attempt's payment entity.
 */
export const fetchSessionData = endpoint<
  BffResponse,
  string,
  { tokenRequestId: string | null; showSavedPaymentMethods?: boolean }
>(
  "GET",
  (sessionAuthKey) => `/api/sessions/${sessionAuthKey}`,
  ({ tokenRequestId, showSavedPaymentMethods }) => {
    const params: Record<string, string> = {};
    if (tokenRequestId) {
      params.token_request_id = tokenRequestId;
    }
    if (showSavedPaymentMethods) {
      params.show_saved_payment_methods = "true";
    }
    return new URLSearchParams(params);
  },
);

type CreatePaymentTokenRequestBody = {
  session_id: string;
  channel_code: string;
  channel_properties: ChannelProperties;
};
/**
 * Creates a payment token.
 */
export const createPaymentToken = endpoint<
  CreatePaymentTokenRequestBody,
  BffPaymentToken,
  null
>("POST", () => `/api/sessions/payment_tokens`);

type CreatePaymentRequestRequestBody = {
  session_id: string;
  channel_code: string;
  channel_properties: ChannelProperties;
  customer?: CreatePaymentRequestCustomer | CustomerDetails;
  save_payment_method?: boolean;
};
/**
 * Creates a payment request.
 */
export const createPaymentRequest = endpoint<
  CreatePaymentRequestRequestBody,
  BffPaymentRequest,
  null
>("POST", () => `/api/sessions/payment_requests`);

type SimulatePaymentRequestRequestBody = {
  channel_code: string;
};
/**
 * Simulates a payment request.
 */
export const simulatePaymentRequest = endpoint<
  SimulatePaymentRequestRequestBody,
  BffPaymentRequest,
  { sessionAuthKey: string; paymentRequestId: string }
>(
  "POST",
  (pathArg) =>
    `/api/sessions/${pathArg.sessionAuthKey}/payment_requests/${pathArg.paymentRequestId}/simulate`,
);

/**
 * Polls the session for updates.
 *
 * Always returns the session.
 * If the session is active, the payment entity will be included.
 * If the session is completed, the succeeded channel will be included.
 */
export const pollSession = endpoint<BffPollResponse, string, string | null>(
  "GET",
  (sessionAuthKey) => `/api/sessions/${sessionAuthKey}/poll`,
  (tokenRequestId) =>
    new URLSearchParams(
      tokenRequestId ? { token_request_id: tokenRequestId } : {},
    ),
);

/**
 * Opens the session update stream. Not declared with endpoint because that always reads the whole response as JSON.
 */
export function streamSession(
  sdkKey: ParsedSdkKey,
  sessionAuthKey: string,
  tokenRequestId: string | null,
): EventSource {
  const url = buildEndpointUrl(
    sdkKey,
    `/api/sessions/${sessionAuthKey}/stream`,
    new URLSearchParams(
      tokenRequestId ? { token_request_id: tokenRequestId } : {},
    ),
  );
  return new EventSource(url);
}

type LookupCardDetailsRequestBody = {
  /**
   * Encrypted card number
   */
  card_number: string;
};
/**
 * Returns metadata about a card number.
 */
export const lookupCardDetails = endpoint<
  LookupCardDetailsRequestBody,
  BffCardDetails,
  string
>("POST", (sessionAuthKey) => `/api/sessions/${sessionAuthKey}/card_info`);

type GetPaymentOptionsRequest = {
  channel_code: string;
  channel_properties?: {
    card_number: string;
  };
};
/**
 * Returns the list of installment plans available if possible.
 */
export const getPaymentOptions = endpoint<
  GetPaymentOptionsRequest,
  BffPaymentOptions,
  string
>(
  "POST",
  (sessionAuthKey) => `/api/sessions/${sessionAuthKey}/payment_options`,
);

type ValidateApplePaySessionRequestBody = {
  validation_url: string;
};
/**
 * Validates an Apple Pay merchant session.
 *
 * The response is an object from Apple that must be handed straight back to `completeMerchantValidation()`.
 */
export const validateApplePaySession = endpoint<
  ValidateApplePaySessionRequestBody,
  unknown,
  string
>(
  "POST",
  (sessionAuthKey) =>
    `/api/sessions/${sessionAuthKey}/validate_apple_pay_session`,
);

/**
 * Gets a googlepay payload
 */
export const googlepayGetConfig = endpoint<BffDigitalWallets, string>(
  "GET",
  (sessionAuthKey) => `/api/sessions/${sessionAuthKey}/google_pay_config`,
);

/**
 * Cancels all googlepay PRs, but if any is successful or pending, returns a poll response instead.
 */
export const googlepayCancel = endpoint<
  undefined,
  BffPollResponse | undefined,
  string
>(
  "POST",
  (sessionAuthKey) => `/api/sessions/${sessionAuthKey}/google_pay_cancel`,
);
