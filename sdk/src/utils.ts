import { BffChannel, ChannelFormField } from "./backend-types/channel";
import { useLayoutEffect, useRef } from "preact/hooks";
import { BffAction } from "./backend-types/payment-entity";
import { BffSession } from "./backend-types/session";
import { internal } from "./internal";
import { XenditComponents } from "./public-sdk";

export const MOCK_NETWORK_DELAY_MS = 300;

export function assert<T>(arg: unknown): asserts arg is NonNullable<T> {
  if (!arg) {
    throw new Error(
      "Assertion failed: argument is null or undefined; this is a bug, please contact support.",
    );
  }
}

export function assertIsArray<T = unknown>(arg: unknown): asserts arg is T[] {
  if (!Array.isArray(arg)) {
    throw new Error(
      "Assertion failed: expected array; this is a bug, please contact support.",
    );
  }
}

export function assertIsNotArray<T = unknown>(
  arg: T,
): asserts arg is Exclude<T, unknown[]> {
  if (Array.isArray(arg)) {
    throw new Error(
      "Assertion failed: expected array; this is a bug, please contact support.",
    );
  }
}

export function assertEquals<T>(a: unknown, b: T): asserts a is T {
  if (a !== b) {
    throw new Error(`Assertion failed; this is a bug, please contact support.`);
  }
}

export function assertNotEquals<const A, const B extends A>(
  a: A,
  b: B,
): asserts a is Exclude<A, B> {
  if (a === b) {
    throw new Error(`Assertion failed; this is a bug, please contact support.`);
  }
}

export const SLEEP_MULTIPLIER = process.env.NODE_ENV === "test" ? 0.01 : 1;

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms * SLEEP_MULTIPLIER));
}

export class AbortError extends Error {
  constructor() {
    super("AbortError");
    this.name = "AbortError";
  }
}

export function isAbortError(error: unknown): error is AbortError {
  return error instanceof AbortError && error.name === "AbortError";
}

/**
 * A sleep function that can be cancelled via an AbortSignal.
 */
export function cancellableSleep(
  ms: number,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    function onAbort() {
      signal?.removeEventListener("abort", onAbort);
      clearTimeout(timeoutId);
      reject(new AbortError());
    }

    const timeoutId = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms * SLEEP_MULTIPLIER);

    // already aborted
    if (signal?.aborted) {
      onAbort();
      return;
    }

    // abort on signal
    signal?.addEventListener("abort", onAbort);
  });
}

export function camelCaseToKebabCase(str: string): string {
  return str.replace(/[A-Z]/gm, (match, offset) => {
    if (offset === 0) return match.toLowerCase();
    return `-${match.toLowerCase()}`;
  });
}

/**
 * Creates an async iterator with exponential delay. Yields the attempt number.
 *
 * Use with async for (const attempt of retryLoop(100, 5)).
 *
 * Delay is mult * base ** attempt
 * e.g. mult = 100ms, tries = 5, base = 2:
 * 100ms, 200ms, 400ms, 800ms, 1600ms
 *
 * Doesn't wait in tests, unless waitInTests=true.
 */
export async function* retryLoop(mult: number, tries: number, base = 2) {
  // first attempt always instant
  yield 0;

  let sleepTime = mult;

  for (let i = 1; i < tries; i++) {
    sleepTime *= base;
    await sleep(sleepTime);
    yield i;
  }
}

export function redirectCanBeHandledInIframe(action: BffAction): boolean {
  if (action.type !== "REDIRECT_CUSTOMER") {
    return false;
  }
  if (action.iframe_capable === false) {
    return false;
  }
  // if iframe_capable is undefined, assume it can be handled in iframe
  return true;
}

/**
 * Return the first action in the list that we understand.
 */
export function findBestAction(
  actions: BffAction[],
  prefersRedirectAction?: boolean,
): BffAction | undefined {
  if (prefersRedirectAction) {
    const redirectAction = actions.find(
      (action) =>
        action.type === "REDIRECT_CUSTOMER" &&
        action.descriptor !== "WEB_GOOGLE_PAYLINK",
    );
    if (redirectAction) {
      return redirectAction;
    }
  }

  const best = actions.find((a) => {
    switch (a.type) {
      case "REDIRECT_CUSTOMER": {
        switch (a.descriptor) {
          case "WEB_URL":
            return true;
          case "DEEPLINK_URL":
            return isAndroidOrIos();
          case "WEB_GOOGLE_PAYLINK":
            return false;
        }
        a satisfies never;
        break;
      }
      case "PRESENT_TO_CUSTOMER":
        return true;
      case "API_POST_REQUEST":
        return false;
    }
    a satisfies never;
    return false;
  });
  if (best) return best;

  // if we don't understand any action, just return the first one, it will fire the fatal-error event later
  // (an empty action list has a special meaning, we should return an unsupported action rather than undefined if we support none of the actions)
  return actions[0];
}

/**
 * Find the paylink action, if it exists and the feature is enabled. Paylinks are disabled if the current channel code uses gpay probe.
 */
export function findPaylinkAction(
  sdk: XenditComponents,
  actions: BffAction[],
  currentChannelCode?: string | null,
): BffAction | undefined {
  if (!sdk[internal].options.enablePaylinks) return undefined;

  // Block paylinks if the current channel is in enableDigitalWalletProbe.channels
  const digitalWalletProbeChannels =
    sdk[internal].options.enableDigitalWalletProbe?.channels;
  if (
    currentChannelCode &&
    digitalWalletProbeChannels?.includes(currentChannelCode)
  ) {
    return undefined;
  }

  const paylinkAction = actions.find(
    (a) =>
      a.type === "REDIRECT_CUSTOMER" && a.descriptor === "WEB_GOOGLE_PAYLINK",
  );

  return paylinkAction;
}

function isAndroidOrIos() {
  const userAgent = navigator.userAgent;

  if (!userAgent) return false;

  if (/android/i.test(userAgent)) {
    return true;
  }

  // iOS detection from: http://stackoverflow.com/a/9039885/177710
  if (/iPad|iPhone|iPod/.test(userAgent)) {
    return true;
  }

  return false;
}

export const MOCK_HOST_ID = "mock";
export const CUSTOM_HOST_ID = "custom";

const hosts: Record<string, string | undefined> = {
  pl: process.env.XENDIT_CHECKOUT_UI_GATEWAY_PROD_LIVE,
  pd: process.env.XENDIT_CHECKOUT_UI_GATEWAY_PROD_DEV,
  sl: process.env.XENDIT_CHECKOUT_UI_GATEWAY_STAGING_LIVE,
  sd: process.env.XENDIT_CHECKOUT_UI_GATEWAY_STAGING_DEV,
};

export function hostFromHostId(hostId: string): string | null {
  return hosts[hostId] ?? null;
}

const telemetryHosts: Record<string, string | undefined> = {
  pl: process.env.XENDIT_TELEMETRY_PROD_LIVE,
  pd: process.env.XENDIT_TELEMETRY_PROD_DEV,
  sl: process.env.XENDIT_TELEMETRY_STAGING_LIVE,
  sd: process.env.XENDIT_TELEMETRY_STAGING_DEV,
};

export function telemetryHostFromHostId(hostId: string): string | null {
  return telemetryHosts[hostId] ?? null;
}

export type ParsedSdkKey = {
  sessionAuthKey: string;
  hostId: string;
  publicKey?: string;
  signature?: string;
  /**
   * When hostId is CUSTOM_HOST_ID, this holds the custom host URL to connect to.
   */
  customHostUrl?: string;
};

/**
 * Resolves the host URL for a parsed SDK key, handling the custom host case.
 */
export function hostFromSdkKey(sdkKey: ParsedSdkKey): string | null {
  if (sdkKey.hostId === CUSTOM_HOST_ID) {
    return sdkKey.customHostUrl ?? null;
  }
  return hostFromHostId(sdkKey.hostId);
}

export function parseSdkKey(
  componentsSdkKey: string,
  hostId?: string,
  customHostUrl?: string,
): ParsedSdkKey {
  if (!componentsSdkKey) {
    throw new Error(
      "The componentsSdkKey option is missing; check the constructor parameters.",
    );
  }
  const parts = componentsSdkKey.split("-");

  // when a custom host URL is provided, connect to it directly. the SDK key is
  // expected to only contain the session auth ID (same shape as the hostId workaround).
  if (parts.length === 2 && customHostUrl) {
    return {
      sessionAuthKey: [parts[0], parts[1]].join("-"),
      hostId: CUSTOM_HOST_ID,
      customHostUrl,
    };
  }

  if (parts.length === 2 && hostId) {
    // checkout-ui workaround
    return {
      sessionAuthKey: [parts[0], parts[1]].join("-"),
      hostId,
    };
  }

  if (
    parts.length < 4 ||
    (parts[2] !== MOCK_HOST_ID && hostFromHostId(parts[2]) === null)
  ) {
    throw new Error(
      "The componentsSdkKey option has the wrong format. Ensure you pass the value returned from the `components_sdk_key` property of the `POST /sessions` response.",
    );
  }

  return {
    sessionAuthKey: [parts[0], parts[1]].join("-"),
    hostId: parts[2],
    publicKey: parts[3],
    signature: parts[4],
  };
}

/**
 * Return a copy of original, with properties from updates applied on top, except undefined properties.
 */
export function mergeIgnoringUndefined<T>(
  original: T,
  updates: Partial<{ [K in keyof T]: T[K] | undefined }>,
): T {
  const result = { ...original };
  for (const key of Object.keys(updates) as (keyof T)[]) {
    const value = updates[key];
    if (value !== undefined) {
      result[key] = value;
    }
  }
  return result;
}

export function usePrevious<T>(value: T) {
  const ref = useRef<T | undefined>(undefined); // Create a ref to store the previous value

  useLayoutEffect(() => {
    ref.current = value; // Update the ref's current value after each render
  });

  // eslint-disable-next-line react-hooks/refs
  return ref.current; // Return the value stored in the ref (which is the previous value)
}

/**
 * Get the form field name for a given channel form field.
 * @param field The channel form field to get the name for.
 * @returns The form field name.
 */
export function formFieldName(field: ChannelFormField): string {
  let id: string;
  if (typeof field.channel_property === "string") {
    id = field.channel_property;
  } else {
    const keys = Object.values(field.channel_property);
    id = keys.join("__");
  }
  return id;
}

const seed =
  process.env.NODE_ENV !== "test" ? Math.floor(Math.random() * 255) : 0;

/**
 * Get an ID for a channel field, for the "id" and label "for" attributes.
 */
export function formFieldId(field: ChannelFormField): string {
  const obfuscatedId = formFieldName(field)
    .split("")
    .map((c) => {
      const code = (c.charCodeAt(0) % 256) ^ seed;
      return code.toString(16);
    })
    .join("");
  return `xendit-id-${obfuscatedId}`;
}

export function randomBits(n: number) {
  let out = 0;
  for (let i = 0; i < n; i++) {
    out |= Math.random() < 0.5 ? 1 << i : 0;
  }
  return out;
}

export function randomBytes(length: number) {
  const arr = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    arr[i] = Math.floor(Math.random() * 256);
  }
  return arr;
}

export function randomHexString(length: number) {
  const bytes = randomBytes(length);
  return Array.from(bytes)
    .map((b) => (b & 0xf).toString(16))
    .join("");
}

export function randomUUID() {
  return [
    randomHexString(8),
    "-",
    randomHexString(4),
    "-",
    "4",
    randomHexString(3),
    "-",
    (0b1000 | randomBits(2)).toString(16),
    randomHexString(3),
    "-",
    randomHexString(12),
  ].join("");
}

/**
 * useId but doesn't sometimes return the same id in different components
 */
export function useIdSafe(): string {
  const id = useRef(randomHexString(12));
  return `xendit-id-${id.current}`;
}

export function canBeSimulated(action: BffAction): boolean {
  switch (action.type) {
    case "PRESENT_TO_CUSTOMER":
      return true;
    default:
      return false;
  }
}

export function errorToString(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ?? error.message;
  }
  if (typeof error === "string") {
    return error;
  }
  try {
    return `Unknown error: ${JSON.stringify(error)}`;
  } catch {
    return "Unknown error";
  }
}

/**
 * Modifies the input object, deleting properties with undefined values, excluding symbol properties or getters.
 */
export function removeUndefinedPropertiesFromObject<T extends object>(
  object: T,
): T {
  for (const key of Object.keys(object) as (keyof T)[]) {
    if (typeof key === "symbol") {
      continue;
    }
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    if (descriptor === undefined) {
      continue;
    }
    if (typeof descriptor.get === "function") {
      continue;
    }
    if (descriptor.value === undefined) {
      delete object[key];
    }
  }
  return object;
}

export function parseEncryptedFieldValue(str: string) {
  const out = {
    version: 0,
    publicKey: "",
    iv: "",
    cipherText: "",
    valid: false,
    validationError: null as string | null,
    withoutValidationError: str,
  };
  if (!str) {
    return out;
  }

  const parts = str.split("-");
  if (parts.length < 6) {
    throw new Error("Invalid encrypted field value format.");
  }
  if (parts[0] !== "xendit") {
    throw new Error("Invalid encrypted field value format.");
  }
  if (parts[1] !== "encrypted") {
    throw new Error("Invalid encrypted field value format.");
  }
  const version = parseInt(parts[2], 10);
  if (isNaN(version) || version <= 0) {
    throw new Error("Invalid encrypted field value format.");
  }
  out.version = version;
  out.publicKey = parts[3];
  out.iv = parts[4];
  out.cipherText = parts[5];
  if (parts.length > 6) {
    if (parts[6] !== "invalid") {
      throw new Error("Invalid encrypted field value format.");
    }
    out.validationError = atob(parts[7]);
    out.withoutValidationError = parts.slice(0, 6).join("-");
  } else {
    out.valid = true;
  }

  return out;
}

const objectIdMap = new WeakMap<object, number>();
let objectIdCounter = 1;
export function objectId(object: object): string {
  if (!objectIdMap.has(object)) {
    objectIdMap.set(object, objectIdCounter++);
  }
  return objectIdMap.get(object)!.toString();
}

export function resolvePairedChannel(
  channels: BffChannel[],
  savePaymentMethod: boolean,
): BffChannel {
  assert(channels.length > 0);
  assert(channels.length <= 2);

  if (channels.length === 2) {
    if (savePaymentMethod) {
      assert(channels[1].allow_save === true);
      return channels[1];
    } else {
      assert(channels[0].allow_save === false);
      return channels[0];
    }
  } else {
    return channels[0];
  }
}

export function satisfiesMinMax(
  session: Pick<BffSession, "amount" | "session_type">,
  channel: BffChannel,
): boolean {
  if (session.session_type !== "PAY") {
    return true; // only pay sessions have min/max
  }

  const amount = session.amount;
  const min = channel.min_amount ?? 0;
  const max = channel.max_amount ?? Number.MAX_VALUE;
  if (amount < min || amount > max) {
    return false;
  }

  return true;
}

export function lockDownInteralProperty(obj: { [internal]: unknown }) {
  // make [internal] non-enumerable
  Object.defineProperty(obj, internal, {
    enumerable: false,
    writable: false,
    configurable: false,
    value: obj[internal],
  });
}

export const BLOCKED_CHANNELS: Record<string, boolean> = {
  BRI_DIRECT_DEBIT: true,
};

// filter out channels not supported by this SDK version
export function removeBlockedChannels(channels: BffChannel[]): BffChannel[] {
  return channels.filter((channel) => !BLOCKED_CHANNELS[channel.channel_code]);
}

/**
 * Returns true if the form has a field of the given type, *before filtering*.
 */
export function formHasFieldOfType(
  form: ChannelFormField[],
  type: string,
): boolean {
  for (const field of form) {
    if (field.type.name === type) {
      return true;
    }
  }
  return false;
}

/**
 * Returns the default value for the save payment method checkbox.
 * If allow_pay_without_save is false, the user cannot uncheck the save checkbox,
 * so we default to true (forced save).
 */
export function getDefaultSavePaymentMethod(channel: BffChannel): boolean {
  return !channel.allow_pay_without_save;
}

/**
 * Returns true if submitting this channel will save the payment method, false othewise.
 */
export function willSavePaymentMethod(
  session: Pick<BffSession, "session_type" | "allow_save_payment_method">,
  channel: BffChannel | null,
  savePaymentMethod: boolean,
): boolean {
  if (!channel) {
    return false;
  }

  if (
    session.session_type === "SAVE" ||
    session.session_type === "SUBSCRIPTION"
  ) {
    return true;
  }

  switch (session.allow_save_payment_method) {
    case "FORCED":
      return true;
    case "OPTIONAL":
      return channel.allow_save && savePaymentMethod;
    default:
      return false;
  }
}

/**
 * Return true if a browser is chrome mobile (recent version only - requires navigator.userAgentData)
 */
export function isChromeMobileBrowser(): boolean {
  type UserAgentData =
    { platform: string; brands: { brand: string }[] } | undefined;
  const userAgentData = (
    navigator as unknown as { userAgentData: UserAgentData }
  ).userAgentData;
  if (!userAgentData) return false;

  const isAndroid = userAgentData.platform === "Android";
  const isChrome = userAgentData.brands.some(
    (brand) => brand.brand === "Google Chrome" || brand.brand === "Chromium",
  );

  return isAndroid && isChrome;
}
