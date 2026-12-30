import {
  XenditActionBeginEvent,
  XenditActionEndEvent,
  XenditCardBinChangedEvent,
  XenditChannelPropertiesChangedEvent,
  XenditCurrentChannelChangedEvent,
  XenditFatalErrorEvent,
  XenditEventListener,
  XenditEventMap,
  XenditInitEvent,
  XenditPaymentRequestCreatedEvent,
  XenditPaymentRequestDiscardedEvent,
  XenditPaymentTokenCreatedEvent,
  XenditPaymentTokenDiscardedEvent,
  XenditReadyEvent,
  XenditSessionCompleteEvent,
  XenditSessionExpiredOrCanceledEvent,
  XenditSubmissionBeginEvent,
  XenditSubmissionResumeEvent,
  XenditSubmissionEndEvent,
  XenditWillRedirectEvent,
  XenditSessionPendingEvent,
  XenditSessionNotPendingEvent,
  XenditWillSavePaymentMethodEvent,
  XenditCustomerDetailsChangedEvent,
} from "./public-event-types";
import {
  XenditSdkOptions as XenditComponentsOptions,
  XenditGetChannelsOptions,
  ActionContainerOptions,
  DigitalWalletOptions,
  XenditChannelPickerOptions,
} from "./public-options-types";
import {
  XenditBusiness,
  XenditCustomer,
  XenditDigitalWallet,
  XenditDigitalWalletCode,
  XenditPaymentChannel,
  XenditPaymentChannelGroup,
  XenditSession,
  XenditSettings,
  XenditSucceededChannel,
} from "./public-data-types";
import { internal } from "./internal";
import { createElement, createRef, RefObject, render } from "preact";
import {
  ChannelPickerRoot,
  XenditClearCurrentChannelEvent,
} from "./components/channel-picker-root";
import { XenditSessionProvider } from "./components/session-provider";
import {
  BffChannel,
  BffChannelUiGroup,
  ChannelProperties,
  ChannelPropertyPrimative,
} from "./backend-types/channel";
import { channelPropertiesChanged } from "./utils-channel-properties";
import {
  ChannelRoot,
  InternalChannelPropertiesChangedEvent,
} from "./components/channel-root";
import { fetchSessionData, validateApplePaySession } from "./api";
import { resolveResumeState, getResumeParams } from "./resume";
import { ChannelFormHandle } from "./components/channel-form";
import { BehaviorTree } from "./lifecycle/behavior-tree-runner";
import {
  behaviorTreeForSdk,
  BlackboardType,
  SdkStatus,
} from "./lifecycle/behavior-tree";
import { BffSession, BffSessionStatus } from "./backend-types/session";
import { BffBusiness } from "./backend-types/business";
import { BffCustomer, CustomerDetails } from "./backend-types/customer";
import { BffPaymentEntity } from "./backend-types/payment-entity";
import {
  InternalBehaviorTreeUpdateEvent,
  InternalNeedsRerenderEvent,
  InternalScheduleMockUpdateEvent,
  InternalUpdateChannelComponentData,
  InternalUpdateCustomerDetailsValues,
  InternalUpdateWorldState,
} from "./private-event-types";
import {
  BffPollResponse,
  BffResponse,
  BffSucceededChannel,
} from "./backend-types/common";
import {
  canBeSimulated,
  errorToString,
  findBestAction,
  getDefaultSavePaymentMethod,
  lockDownInteralProperty,
  mergeIgnoringUndefined,
  MOCK_NETWORK_DELAY_MS,
  ParsedSdkKey,
  parseSdkKey,
  removeBlockedChannels,
  resolvePairedChannel,
  satisfiesMinMax,
  sleep,
} from "./utils";
import { makeTestSdkKey } from "./data/test-data-modifiers";
import { PaymentEntityRequiresActionBehavior } from "./lifecycle/behaviors/payment-entity-requires-action";
import { SubmissionError } from "./lifecycle/behaviors/submission";
import {
  bffBusinessToPublic,
  bffChannelsToPublic,
  bffCustomerToPublic,
  bffDigitalWalletsToPublic,
  bffSessionToPublic,
  bffSettingsToPublic,
  bffSucceededChannelToPublic,
  bffUiGroupsToPublic,
  findChannelPairs,
  getChannelCodesForTelemetry,
} from "./bff-marshal";
import { BffCardDetails } from "./backend-types/card-details";
import { createTFunction, loadLocale, Locale, TFunction } from "./localization";
import { amountFormat as _amountFormat } from "./amount-format";
import { BffPaymentOptions } from "./backend-types/payment-options";
import { DigitalWalletContainer } from "./components/digital-wallet-container";
import { BffDigitalWallets } from "./backend-types/digital-wallets";
import { BffSettings } from "./backend-types/settings";
import { ChannelInvalidBehavior } from "./lifecycle/behaviors/channel-invalid";
import { SessionActiveBehavior } from "./lifecycle/behaviors/session-active";
import { ChannelValidBehavior } from "./lifecycle/behaviors/channel-valid";
import { SessionFailedBehavior } from "./lifecycle/behaviors/session-failed";
import { CustomerDetailsFormHandle } from "./components/customer-form";
import {
  CustomerDetailsForm,
  CustomerDetailsFormHandle as CustomerDetailsFormComponentHandle,
} from "./components/customer-details-form";
import {
  buildCustomerFieldPlan,
  CustomerDetailsValues,
  EMPTY_CUSTOMER_DETAILS_VALUES,
  isCustomerDetailsFormActive,
  parseCustomerFieldsConfig,
} from "./customer-fields";
import { getTelemetry, SessionTelemetry } from "./telemetry";
import { TelemetryEvents } from "./telemetry-events";
import { NetworkError } from "./networking";
import {
  getLibphonenumber,
  preloadLibphonenumber,
} from "./libphonenumber-loader";

/**
 * @internal
 * Represents payment channel state.
 */
type CachedChannelComponent = {
  element: HTMLElement;
  channel: XenditPaymentChannel;
  channelProperties: ChannelProperties | null;
  channelFormRef: RefObject<ChannelFormHandle | null>;
  customerDetailsFormRef: RefObject<ChannelFormHandle | null>;
  data: ChannelComponentData;
};

/**
 * @internal
 * Properties of a component updatable by events
 */
export type ChannelComponentData = {
  isOneclick: boolean;
  fromChannelPicker?: boolean;
  savePaymentMethod: boolean;
  cardBin: string | null;
  cardDetails: {
    cardNumber: string;
    details: BffCardDetails | null;
  } | null;
  paymentOptions: {
    cardNumber: string | null;
    options: BffPaymentOptions | null;
  } | null;
  customerDetails: CustomerDetails | null;
};

/**
 * @internal
 * The session and associated entities that we get from the backend.
 */
export type WorldState = {
  business: BffBusiness;
  customer: BffCustomer | null;
  session: BffSession;
  channels: BffChannel[];
  channelUiGroups: BffChannelUiGroup[];
  digitalWallets: BffDigitalWallets | null;
  paymentEntity: BffPaymentEntity | null;
  sessionTokenRequestId: string | null;
  succeededChannel: BffSucceededChannel | null;
  experiments: Record<string, unknown>;
  settings: BffSettings | null;
};

/**
 * @internal
 * Updatable parts of the world state. Nulls are written, undefineds are ignored.
 */
export type UpdatableWorldState = {
  [
    K in
      | "session"
      | "customer"
      | "paymentEntity"
      | "sessionTokenRequestId"
      | "succeededChannel"
  ]?: WorldState[K] | undefined;
};

/**
 * @internal
 * Used to assert that the SDK is initialized.
 */
type InitializedSdk = {
  [internal]: {
    worldState: WorldState;
  };
};

/**
 * @public
 */
export class XenditComponents extends EventTarget {
  /**
   * @internal
   */
  public t: TFunction = (str: string): string => {
    throw new Error("Localization used before initialization; this is a bug.");
  };

  /**
   * @internal
   */
  protected [internal]: {
    /**
     * Parsed SDK key components.
     */
    sdkKey: ParsedSdkKey;

    /**
     * User-provided options.
     */
    options: XenditComponentsOptions;

    /**
     * The session and ascociated data from the backend.
     */
    worldState: WorldState | null;

    /**
     * Behavior tree for state management.
     */
    behaviorTree: BehaviorTree<BlackboardType>;

    /**
     * Components the user has created
     */
    liveComponents: {
      channelPicker: HTMLElement | null;
      channelPickerOptions: XenditChannelPickerOptions | null;
      paymentChannels: Map<string, CachedChannelComponent>;
      customerDetailsForm: {
        element: HTMLElement;
        ref: RefObject<CustomerDetailsFormComponentHandle | null>;
        values: CustomerDetailsValues;
      } | null;
      actionContainer: HTMLElement | null;
      actionContainerDestroyTimer: ReturnType<typeof setTimeout> | null;
      actionInstructionsContainer: HTMLElement | null;
      actionInstructionsContainerDestroyTimer: ReturnType<
        typeof setTimeout
      > | null;
      digitalWalletContainer: Map<
        XenditDigitalWalletCode,
        {
          element: HTMLElement;
          options: DigitalWalletOptions<XenditDigitalWalletCode> | undefined;
        }
      >;
    };

    /**
     * For sending telemetry events.
     */
    telemetry: SessionTelemetry;

    /**
     * The most recently created payment channel component's channel code.
     * This is used as a key into `paymentChannelComponents`.
     */
    currentChannelCode: string | null;

    /**
     * The ongoing digital wallet submission, if any.
     */
    currentDigitalWalletSubmission: {
      digitalWalletCode: XenditDigitalWalletCode;
      channelCode: string;
      channelProperties: ChannelProperties;
      channelData: ChannelComponentData;
      instantSubmissionError: SubmissionError | null;
      useFakeSubmissionFlow: boolean;
    } | null;

    /**
     * Tracks which event listeners are present on the SDK instance.
     */
    eventListenersPresent: Map<string, boolean>;
  };

  /**
   * @public
   * Initialize the SDK for a given session.
   *
   * You can get the components sdk key from the components_sdk_key field of the
   * `POST /sessions` or `GET /session` endpoints.
   *
   * This creates an object that can be used to create UI components, that allow
   * users to make payment or save tokens, using a variety of channels, depending on
   * the session configuration.
   *
   * @example
   * ```
   * // initialize
   * const components = new XenditComponents({
   *   componentsSdkKey: "your-session-client-key",
   * });
   * ```
   */
  constructor(options: XenditComponentsOptions) {
    super();

    if (typeof window === "undefined" || typeof document === "undefined") {
      throw new Error("XenditComponents can only be instantiated in a browser");
    }

    if (window.location.origin === "null") {
      throw new Error(
        "XenditComponents cannot be used when the page origin is null",
      );
    }

    const sdkKey = parseSdkKey(
      options.componentsSdkKey,
      options.hostId,
      options.customHostUrl,
    );
    const telemetry = new SessionTelemetry(
      this,
      Boolean(options.logTelemetryEvents),
    );
    this[internal] = {
      sdkKey,
      options,
      worldState: null,
      liveComponents: {
        channelPicker: null,
        channelPickerOptions: null,
        paymentChannels: new Map(),
        customerDetailsForm: null,
        actionContainer: null,
        actionContainerDestroyTimer: null,
        actionInstructionsContainer: null,
        actionInstructionsContainerDestroyTimer: null,
        digitalWalletContainer: new Map(),
      },
      behaviorTree: new BehaviorTree<BlackboardType>(behaviorTreeForSdk, {
        sdk: this,
        telemetry,
        sdkKey,
        mock: this.isMock(),
        sdkStatus: "LOADING",
        sdkFatalErrorMessage: null,
        sdkFatalErrorUserMessage: null,
        channel: null,
        currentChannelCode: null,
        channelProperties: null,
        channelData: null,
        channelIsDigitalWallet: false,
        customerDetailsFormValues: { ...EMPTY_CUSTOMER_DETAILS_VALUES },
        instantSubmissionError: null,
        dispatchEvent: this.dispatchEvent.bind(this),
        world: null,
        submissionRequested: false,
        simulatePaymentRequested: false,
        digitalWalletProbeAvailable: true,
        useFakeSubmissionFlow: false,
        actionCompleted: false,
        redirectReturnPending: false,
        pollImmediatelyRequested: false,
        prefersRedirectAction: false,
        sessionRecvTime: 0,
      }),
      telemetry,
      currentChannelCode: null,
      currentDigitalWalletSubmission: null,
      eventListenersPresent: new Map(),
    };
    lockDownInteralProperty(this as unknown as { [internal]: unknown });

    // log fatal errors if user didn't attach a listener
    this.addEventListener("fatal-error", (event) => {
      const fatalErrorEvent = event as XenditFatalErrorEvent;
      if (!this[internal].eventListenersPresent.get("fatal-error")) {
        console.error(
          `XenditComponents: A "fatal-error" event occurred but no event listener was attached: ${fatalErrorEvent.message}`,
        );
      }
    });
    this[internal].eventListenersPresent.set("fatal-error", false);

    this.behaviorTreeUpdate();

    // internal event listeners
    (this as EventTarget).addEventListener(
      InternalUpdateWorldState.type,
      this.onUpdateWorldState.bind(this),
    );
    (this as EventTarget).addEventListener(
      InternalUpdateChannelComponentData.type,
      this.onUpdateChannelComponentData.bind(this),
    );
    (this as EventTarget).addEventListener(
      InternalUpdateCustomerDetailsValues.type,
      this.onUpdateCustomerDetailsValues.bind(this),
    );
    (this as EventTarget).addEventListener(
      InternalBehaviorTreeUpdateEvent.type,
      this.behaviorTreeUpdate.bind(this),
    );
    let hasScheduledRender = false;
    (this as EventTarget).addEventListener(
      InternalNeedsRerenderEvent.type,
      () => {
        if (hasScheduledRender) return;
        hasScheduledRender = true;
        queueMicrotask(() => {
          hasScheduledRender = false;
          this.rerenderAllComponents();
          this.syncInertAttribute();
        });
      },
    );

    // Initialize session data asynchronously
    this.initializeAsync();
  }

  /**
   * @internal
   * Initialize session data asynchronously
   */
  protected async initializeAsync(): Promise<void> {
    // Start loading libphonenumber and locale data in the background
    preloadLibphonenumber();

    let localeDataPromise = this[internal].options.preloadLocale
      ? loadLocale(this[internal].options.preloadLocale)
      : null;

    // On resume, it send token_request_id so the response also includes that attempt's payment entity.
    const resumeParams = this[internal].options.resume
      ? getResumeParams(window.location.search)
      : null;
    if (resumeParams && !resumeParams.tokenRequestId) {
      // Without an await the fatal-error event can fire inside the constructor, before the caller can add a listener
      await Promise.resolve();
      this[internal].behaviorTree.bb.sdkStatus = "FATAL_ERROR";
      this[internal].behaviorTree.bb.sdkFatalErrorMessage =
        "The resume flag is set but the expected query string parameters are missing. Ensure the query string parameters are not modified.";

      getTelemetry(this).appendAndPushScope(TelemetryEvents.Resume(false));

      this.behaviorTreeUpdate();
      return;
    }

    let bff: BffResponse;
    try {
      // Fetch session data from the server
      bff = await fetchSessionData(
        this[internal].sdkKey,
        this[internal].sdkKey.sessionAuthKey,
        {
          tokenRequestId: resumeParams?.tokenRequestId ?? null,
          showSavedPaymentMethods:
            this[internal].options.showSavedPaymentMethods,
        },
      );
      const interceptChannelsFn =
        this[internal].options.interceptChannelConfig ?? ((config) => config);
      const intercepted = interceptChannelsFn({
        channels: removeBlockedChannels(bff.channels),
        channel_ui_groups: bff.channel_ui_groups,
      });
      getTelemetry(this).setExperiments(bff.experiments);
      bff.channels = intercepted.channels;
      bff.channel_ui_groups = intercepted.channel_ui_groups;
    } catch (error) {
      this[internal].behaviorTree.bb.sdkStatus = "FATAL_ERROR";
      this[internal].behaviorTree.bb.sdkFatalErrorMessage =
        errorToString(error);
      if (error instanceof NetworkError) {
        this[internal].behaviorTree.bb.sdkFatalErrorUserMessage =
          error.errorResponse.error_content ?? null;
      }
      getTelemetry(this).append(
        resumeParams
          ? TelemetryEvents.Resume(false)
          : TelemetryEvents.Loaded(false),
      );

      this.behaviorTreeUpdate();
      return;
    }

    // If the session mode is not COMPONENTS, the SDK must be initialized on a first-party host.
    if (
      bff.session.mode === "PAYMENT_LINK" &&
      !bff.allow_payment_link_mode_embed
    ) {
      this[internal].behaviorTree.bb.sdkStatus = "FATAL_ERROR";
      this[internal].behaviorTree.bb.sdkFatalErrorMessage =
        "The session mode is not COMPONENTS";
    }

    let resumePaymentEntity: BffPaymentEntity | null = null;
    let resumeSessionTokenRequestId: string | null = null;
    if (resumeParams?.tokenRequestId) {
      const resumeState = resolveResumeState(
        bff,
        resumeParams.tokenRequestId,
        resumeParams.componentStatus,
      );
      if (resumeState) {
        resumePaymentEntity = resumeState.paymentEntity;
        resumeSessionTokenRequestId = resumeState.sessionTokenRequestId;
        this[internal].behaviorTree.bb.submissionRequested = "resume";
      }
    }

    // if we didn't already preload the locale, load it now
    localeDataPromise = localeDataPromise ?? loadLocale(bff.session.locale);

    // Wait for background loaded js
    try {
      await Promise.all([getLibphonenumber(), localeDataPromise]);
    } catch (error) {
      this[internal].behaviorTree.bb.sdkStatus = "FATAL_ERROR";
      this[internal].behaviorTree.bb.sdkFatalErrorMessage =
        errorToString(error);

      getTelemetry(this).append(
        resumeParams
          ? TelemetryEvents.Resume(false)
          : TelemetryEvents.Loaded(false),
      );

      this.behaviorTreeUpdate();
      return;
    }

    // telemetry for successful load
    if (resumePaymentEntity) {
      getTelemetry(this).appendAndPushScope(TelemetryEvents.Resume(true));
    } else {
      const channelList = getChannelCodesForTelemetry(
        bff.session,
        bff.channels,
        null,
      );
      getTelemetry(this).appendAndPushScope(
        TelemetryEvents.Loaded(true, channelList),
      );
    }

    // Update world state
    this.dispatchEvent(
      new InternalUpdateWorldState({
        business: bff.business,
        customer: bff.customer,
        session: bff.session,
        channels: bff.channels,
        channelUiGroups: bff.channel_ui_groups,
        digitalWallets: bff.digital_wallets ?? null,
        paymentEntity: resumePaymentEntity,
        sessionTokenRequestId: resumeSessionTokenRequestId,
        succeededChannel: bff.succeeded_channel ?? null,
        experiments: bff.experiments,
        settings: bff.settings,
      } satisfies WorldState),
    );
  }

  /**
   * @internal
   * Throws if the SDK is not initialized.
   */
  public assertInitialized(): asserts this is InitializedSdk {
    if (!this[internal].worldState) {
      throw new Error(
        "The session data is not loaded. Listen for the `init` event. Only `createChannelPickerComponent` can be called before initialization.",
      );
    }
  }

  /**
   * @internal
   */
  public isMock(): boolean {
    return false;
  }

  /**
   * @internal
   */
  public isProdLive() {
    return this[internal].sdkKey.hostId === "pl";
  }

  /**
   * @internal
   */
  public isDevelopmentEnv() {
    return (
      this[internal].sdkKey.hostId === "pd" ||
      this[internal].sdkKey.hostId === "sd"
    );
  }

  /**
   * @internal
   */
  public supportsSimulationScenarios(): boolean {
    return this.isMock() || this.isDevelopmentEnv();
  }

  /**
   * @internal
   */
  private findChannel(channelCode: string) {
    this.assertInitialized();

    // TODO: use a map
    const channel = this[internal].worldState.channels.find(
      (ch) => ch.channel_code === channelCode,
    );
    return channel ?? null;
  }

  /**
   * @internal
   * Updates the session or other ascociated entities and syncs everything that depends on them.
   */
  private onUpdateWorldState(event: Event) {
    const data = (event as InternalUpdateWorldState).data;
    if (data.session) {
      // the session's expires_ttl counts down from now
      this[internal].behaviorTree.bb.sessionRecvTime = Date.now();
    }
    this[internal].worldState = mergeIgnoringUndefined(
      this[internal].worldState ?? ({} as WorldState),
      data,
    );

    let locale = this[internal].worldState.session.locale;

    // if preload was requested but it doesn't match the session, fallback to english
    const preloadLocale = this[internal].options.preloadLocale;
    if (preloadLocale && preloadLocale !== locale) locale = "en";

    // update t fn
    this.t = createTFunction(
      locale,
      this[internal].options.interceptLocaleStrings,
    );

    // update everything
    this.behaviorTreeUpdate();
    this.rerenderAllComponents();
  }

  /**
   * @internal
   * Updates channel component data and updates behavior tree and rerenders.
   */
  private onUpdateChannelComponentData(event: Event) {
    const channelCode = (event as InternalUpdateChannelComponentData)
      .channelCode;
    const newData = (event as InternalUpdateChannelComponentData).data;
    const component =
      this[internal].liveComponents.paymentChannels.get(channelCode);
    if (!component) {
      return;
    }

    if (newData.cardBin && newData.cardBin !== component.data.cardBin) {
      // schemes/countryCodes come from the same card_info response as this bin
      const details =
        newData.cardDetails?.details ?? component.data.cardDetails?.details;
      this.dispatchEvent(
        new XenditCardBinChangedEvent(
          channelCode,
          newData.cardBin,
          details?.schemes ?? [],
          details?.country_codes ?? [],
        ),
      );
    }

    component.data = mergeIgnoringUndefined(component.data, newData);
    this.behaviorTreeUpdate();

    // TODO: need to re-collect all channel properties since form fields may have been added or removed
    this.rerenderAllComponents();
  }

  /**
   * @internal
   * Stores customer details form values, updates behavior tree, rerenders and fires the public event.
   */
  private onUpdateCustomerDetailsValues(event: Event) {
    const component = this[internal].liveComponents.customerDetailsForm;
    if (!component) {
      return;
    }

    const values = (event as InternalUpdateCustomerDetailsValues).values;
    component.values = values;
    this.behaviorTreeUpdate();
    this.rerenderAllComponents();
    this.dispatchEvent(
      new XenditCustomerDetailsChangedEvent({ ...component.values }),
    );
  }

  /**
   * @internal
   * Updates the behavior tree with the latest world state and component state.
   */
  private behaviorTreeUpdate(): void {
    const bb = this[internal].behaviorTree.bb;

    if (bb.sdkStatus === "LOADING" && this[internal].worldState) {
      bb.sdkStatus = "ACTIVE";
    }

    bb.world = this[internal].worldState;
    bb.currentChannelCode = this[internal].currentChannelCode;
    bb.customerDetailsFormValues = this[internal].liveComponents
      .customerDetailsForm?.values ?? { ...EMPTY_CUSTOMER_DETAILS_VALUES };

    if (this[internal].currentDigitalWalletSubmission) {
      // populate data for digital wallet submission
      bb.channel = this.findChannel(
        this[internal].currentDigitalWalletSubmission.channelCode,
      );
      bb.channelProperties =
        this[internal].currentDigitalWalletSubmission.channelProperties;
      bb.channelData =
        this[internal].currentDigitalWalletSubmission.channelData;
      bb.channelIsDigitalWallet = true;
      bb.instantSubmissionError =
        this[internal].currentDigitalWalletSubmission.instantSubmissionError;
      bb.useFakeSubmissionFlow =
        this[internal].currentDigitalWalletSubmission.useFakeSubmissionFlow;
    } else {
      // populate data for normal channel component
      const component = this[internal].currentChannelCode
        ? this[internal].liveComponents.paymentChannels.get(
            this[internal].currentChannelCode,
          )
        : null;
      bb.channel = component
        ? resolvePairedChannel(
            component.channel[internal],
            component.data.savePaymentMethod,
          )
        : null;
      bb.channelProperties = component ? component.channelProperties : null;
      bb.channelData = component ? component.data : null;
      bb.channelIsDigitalWallet = false;
    }

    try {
      this[internal].behaviorTree.update();
    } catch (error) {
      // crash handler, move to fatal error state
      this[internal].behaviorTree.bb.sdkStatus = "FATAL_ERROR";
      this[internal].behaviorTree.bb.sdkFatalErrorMessage =
        errorToString(error);
      this[internal].behaviorTree.update();
    }
  }

  /**
   * @internal
   * Return the current SDK status.
   */
  public getSdkStatus(): SdkStatus {
    // TODO: pass this as a prop into SessionProvider instead
    return this[internal].behaviorTree.bb.sdkStatus;
  }

  /**
   * @internal
   * Return the session status, EXPIRED once the behavior tree finds the TTL has run out.
   */
  public getSessionStatus(): BffSessionStatus {
    this.assertInitialized();
    const status = this[internal].worldState.session.status;
    if (
      status === "ACTIVE" &&
      this[internal].behaviorTree.findBehavior(SessionFailedBehavior)
    ) {
      return "EXPIRED";
    }
    return status;
  }

  /**
   * @internal
   * Rerender everything.
   */
  private rerenderAllComponents() {
    // re-render live components
    this.renderChannelPicker();
    this.renderCustomerDetailsForm();
    for (const channelCode of this[
      internal
    ].liveComponents.paymentChannels.keys()) {
      this.renderPaymentChannel(channelCode);
    }
    for (const digitalWalletCode of this[
      internal
    ].liveComponents.digitalWalletContainer.keys()) {
      this.renderDigitalWalletComponent(digitalWalletCode);
    }
  }

  /**
   * @public
   * Retrieve the xendit session object.
   */
  getSession(): XenditSession {
    this.assertInitialized();
    return bffSessionToPublic({
      ...this[internal].worldState.session,
      status: this.getSessionStatus(),
    });
  }

  /**
   * @public
   * Retrieve the customer associated with the session.
   */
  getCustomer(): XenditCustomer | null {
    this.assertInitialized();
    if (!this[internal].worldState.customer) return null;
    return bffCustomerToPublic(this[internal].worldState.customer);
  }

  /**
   * @internal
   * Retrieve the business associated with the session.
   */
  getBusiness(): XenditBusiness | null {
    this.assertInitialized();
    if (!this[internal].worldState.business) return null;
    return bffBusinessToPublic(this[internal].worldState.business);
  }

  /**
   * @internal
   * Retrieve the session settings set by the business.
   */
  getSettings(): XenditSettings | null {
    this.assertInitialized();
    return bffSettingsToPublic(this[internal].worldState.settings);
  }

  /**
   * @internal
   * True iff the customer details form renders at least one field for this session.
   * Independent of the selected channel.
   */
  isCustomerDetailsFormRequired(): boolean {
    this.assertInitialized();
    const world = this[internal].worldState;
    return isCustomerDetailsFormActive({
      sessionMode: world.session.mode,
      hasCustomer: !!world.customer,
      config: parseCustomerFieldsConfig(world.settings?.customer_fields),
    });
  }

  /**
   * @internal
   * Retrieve the payment channel used to complete the session
   */
  getSucceededChannel(): XenditSucceededChannel | null {
    this.assertInitialized();
    if (!this[internal].worldState.business) return null;
    return bffSucceededChannelToPublic(
      this[internal].worldState.succeededChannel,
    );
  }

  /**
   * @internal
   * Retrieve experiment flags.
   */
  getExperiments(): Record<string, unknown> {
    this.assertInitialized();
    return this[internal].worldState.experiments;
  }

  /**
   * @public
   * Retrieve the list of payment channels available for this session.
   *
   * The channels are organized in a way that is appropriate to show to users.
   * You can use this to render your channel picker UI.
   *
   * You can pass `{filter: "CHANNEL_CODE"}` to filter channels by string or regexp.
   */
  getActiveChannelGroups(
    options?: XenditGetChannelsOptions,
  ): XenditPaymentChannelGroup[] {
    this.assertInitialized();
    return bffUiGroupsToPublic(
      this[internal].worldState.channels,
      this[internal].worldState.channelUiGroups,
      {
        options: {
          filter: options?.filter,
          filterMinMax: options?.filterMinMax ?? true,
        },
        session: this[internal].worldState.session,
        pairChannels: findChannelPairs(this[internal].worldState.channels),
      },
    );
  }

  /**
   * @public
   * Retrieve an unorganized list of payment channels available for this session.
   *
   * Use this when you need to search for specific channels. When rendering your UI,
   * consider using `getActiveChannelGroups` if you support many channels.
   *
   * You can pass `{filter: "CHANNEL_CODE"}` to filter channels by string or regexp.
   */
  getActiveChannels(
    options?: XenditGetChannelsOptions,
  ): XenditPaymentChannel[] {
    this.assertInitialized();
    return bffChannelsToPublic(
      this[internal].worldState.channels,
      this[internal].worldState.channelUiGroups,
      {
        options: {
          filter: options?.filter,
          filterMinMax: options?.filterMinMax ?? true,
        },
        session: this[internal].worldState.session,
        pairChannels: findChannelPairs(this[internal].worldState.channels),
      },
    );
  }

  /**
   * @public
   * Creates a drop-in UI component for selecting a channel and making payments.
   *
   * This returns a div immediately. The component will be populated after
   * initialization is complete. You should insert this div into the DOM.
   *
   * Calling this again will destroy it and return a new element. Manually
   * destroying the component is not necessary, removing it from the DOM is sufficient.
   *
   * @example
   * ```
   * const channelPickerDiv = components.createChannelPickerComponent();
   * document.querySelector(".payment-container").appendChild(channelPickerDiv);
   * ```
   */
  createChannelPickerComponent(
    options?: XenditChannelPickerOptions,
  ): HTMLElement {
    // destroy previous instance if it exists
    if (this[internal].liveComponents.channelPicker) {
      this.destroyComponent(this[internal].liveComponents.channelPicker);
    }

    const container = document.createElement("xendit-channel-picker");
    container.setAttribute("translate", "no");

    // Store the container and options for later population
    this[internal].liveComponents.channelPicker = container;
    this[internal].liveComponents.channelPickerOptions = options ?? null;

    // If initialization is complete, populate immediately
    // Otherwise, it will be populated when initializeAsync completes
    if (this[internal].worldState) {
      this.renderChannelPicker();
    }

    this.setupUiEventsForChannelPicker(container);

    return container;
  }

  /**
   * @internal
   * Used by the first-party checkout page only.
   *
   * Creates a UI component for collecting customer details (name, email, phone number and
   * shipping address), according to the `customer_fields` setting of the session.
   *
   * Only sessions in `PAYMENT_LINK` mode collect customer details. For other sessions,
   * (or when the session already has a customer) the returned element is empty.
   *
   * Calling this again destroys the previous customer details form.
   *
   * This returns a HTML Element, which you should insert into the DOM.
   */
  createCustomerDetailsFormComponent(): HTMLElement {
    this.assertInitialized();

    const existing = this[internal].liveComponents.customerDetailsForm;
    if (existing) {
      this.destroyComponent(existing.element);
    }

    const element = document.createElement("xendit-customer-details-form");
    element.setAttribute("translate", "no");

    this[internal].liveComponents.customerDetailsForm = {
      element,
      ref: createRef<CustomerDetailsFormComponentHandle>(),
      values: { ...EMPTY_CUSTOMER_DETAILS_VALUES },
    };

    this.renderCustomerDetailsForm();
    this.syncInertAttribute();

    return element;
  }

  /**
   * @internal
   * Render the existing customer details form element
   */
  private renderCustomerDetailsForm(): void {
    this.assertInitialized();

    const component = this[internal].liveComponents.customerDetailsForm;
    if (!component) return;

    const world = this[internal].worldState;
    const plan = buildCustomerFieldPlan({
      sessionMode: world.session.mode,
      hasCustomer: !!world.customer,
      config: parseCustomerFieldsConfig(world.settings?.customer_fields),
      channelRequiresCustomerDetails:
        !!this[internal].behaviorTree.bb.channel?.requires_customer_details,
      values: component.values,
    });

    render(
      createElement(XenditSessionProvider, {
        data: world,
        sdk: this,
        children: createElement(CustomerDetailsForm, {
          ref: component.ref,
          plan,
          values: component.values,
          onChange: (values: CustomerDetailsValues) => {
            // values are stored here so they survive re-renders
            const live = this[internal].liveComponents.customerDetailsForm;
            if (live !== component) return;
            this.dispatchEvent(new InternalUpdateCustomerDetailsValues(values));
          },
        }),
      }),
      component.element,
    );
  }

  /**
   * @internal
   * Render an existing channel picker element
   */
  private renderChannelPicker(): void {
    this.assertInitialized();

    const container = this[internal].liveComponents.channelPicker;
    if (!container) return;

    const options = this[internal].liveComponents.channelPickerOptions;
    const oneClickQr = options?.oneClickQr ?? false;

    render(
      createElement(XenditSessionProvider, {
        data: this[internal].worldState,
        sdk: this,
        children: createElement(ChannelPickerRoot, {
          enableOneClickQr: oneClickQr,
        }),
      }),
      container,
    );
  }

  /**
   * @internal
   * Handles events from the channel picker component.
   */
  private setupUiEventsForChannelPicker(container: HTMLElement): void {
    // clear current channel when the channel picker accordion is closed
    container.addEventListener(
      XenditClearCurrentChannelEvent.type,
      (_event) => {
        this.assertInitialized();

        // do nothing if the current channel is not in the same ui group as the event
        const event = _event as XenditClearCurrentChannelEvent;
        const currentChannelCode = this[internal].currentChannelCode;
        if (!currentChannelCode) return;
        const channel = this[internal].worldState.channels.find(
          (ch) => ch.channel_code === currentChannelCode,
        );
        if (!channel || channel.ui_group !== event.uiGroup) return;

        // clear active channel
        this.setCurrentChannel(null);
      },
    );
  }

  /**
   * @public
   * Creates a UI component for making payments with a specific channel. It will
   * contain form fields, and/or instructions for the user.
   *
   * This also makes the provided channel "current", the `submit` method
   * will use that channel.
   *
   * This returns a div. You should insert this div into the DOM. Creating a new
   * component multiple times for the same channel will return the same component instance.
   *
   * Destroying the component manually is not necessary, removing it from the DOM is sufficient,
   * but if you want to clear the form state, you can do so with the `destroyComponent` method.
   *
   * @example
   * ```
   * const cardsChannel = components.getActiveChannels({ filter: "CARDS" })[0];
   * const paymentComponent = components.createChannelComponent(cardsChannel);
   * document.querySelector(".payment-container").appendChild(paymentComponent);
   * ```
   */
  createChannelComponent(channel: XenditPaymentChannel): HTMLElement;
  /** @internal */
  createChannelComponent(
    channel: XenditPaymentChannel,
    options: {
      active?: boolean;
      noCache?: boolean;
      isOneclick?: boolean;
      fromChannelPicker?: boolean;
    },
  ): HTMLElement;
  /** @internal */
  createChannelComponent(
    channel: XenditPaymentChannel,
    options: {
      active?: boolean;
      noCache?: boolean;
      isOneclick?: boolean;
      fromChannelPicker?: boolean;
    } = {
      active: true,
    },
  ): HTMLElement {
    this.assertInitialized();

    if (
      !satisfiesMinMax(this[internal].worldState.session, channel[internal][0])
    ) {
      throw new Error(
        `Cannot create channel component: \`session.amount\` is outside of the channel's min/max amount.`,
      );
    }

    const channelCode = channel[internal][0].channel_code;

    if (options.active) {
      // make it active (before creating the component)
      this[internal].currentChannelCode = channelCode;
    }

    // return previously created component if it exists
    const cachedComponent =
      this[internal].liveComponents.paymentChannels.get(channelCode);
    const channelFormRef = createRef<ChannelFormHandle>();
    const customerDetailsFormRef = createRef<CustomerDetailsFormHandle>();
    let container: HTMLElement;

    if (cachedComponent && !options.noCache) {
      container = cachedComponent.element;
      // The picker selects a channel via `setCurrentChannel`, which internally
      // calls `createChannelComponent` (without `fromChannelPicker`) and caches
      // the component. The picker group then calls `createChannelComponent`
      // again with `fromChannelPicker: true`, so we carry the flag onto the
      // cached data only in the picker context. The option is only ever set by
      // the picker path, so the direct path is unaffected.
      if (options.fromChannelPicker !== undefined) {
        cachedComponent.data.fromChannelPicker = options.fromChannelPicker;
      }
    } else {
      container = document.createElement("xendit-payment-channel");
      container.setAttribute("data-channel-code", channelCode);
      container.setAttribute("inert", "");
      container.setAttribute("translate", "no");
      container.style.setProperty(
        "--xendit-channel-brand-color",
        channel[internal][0].brand_color,
      );

      this.setupUiEventsForPaymentChannel(container);
      this[internal].liveComponents.paymentChannels.set(channelCode, {
        element: container,
        channel,
        channelProperties: null,
        channelFormRef: channelFormRef,
        customerDetailsFormRef: customerDetailsFormRef,
        data: {
          isOneclick: !!options.isOneclick,
          fromChannelPicker: !!options.fromChannelPicker,
          savePaymentMethod: getDefaultSavePaymentMethod(channel[internal][0]),
          cardBin: null,
          cardDetails: null,
          paymentOptions: null,
          customerDetails: channel[internal][0].requires_customer_details
            ? { given_names: "" }
            : null,
        },
      });
    }

    this.renderPaymentChannel(channelCode);
    if (options.active) {
      this.behaviorTreeUpdate();
      this.syncInertAttribute();
    }

    // rerender other components next tick because we may already be in a render
    this.dispatchEvent(new InternalNeedsRerenderEvent());

    return container;
  }

  /**
   * @internal
   * Render an existing payment channel element
   */
  private renderPaymentChannel(channelCode: string): void {
    this.assertInitialized();

    const component =
      this[internal].liveComponents.paymentChannels.get(channelCode);
    if (!component) return;

    const channelObject = component.channel;

    render(
      createElement(XenditSessionProvider, {
        data: this[internal].worldState,
        sdk: this,
        children: createElement(ChannelRoot, {
          channelOrPair: channelObject[internal],
          channelData: component.data,
          savePaymentMethod: component.data.savePaymentMethod,
          formRef: component.channelFormRef,
          customerDetailsFormRef: component.customerDetailsFormRef,
        }),
      }),
      component.element,
    );
  }

  /**
   * @public
   * Returns a list of digital wallets available for this session.
   *
   * For `GOOGLE_PAY`:
   *
   * A channel supported by Google Pay must be active for the session, and Google Pay must be available
   * in the session's country, and you must have configured your merchant ID on the Xendit dashboard.
   *
   * (Note that our hosted checkout doesn't have the requirement to provide a merchant ID)
   */
  public getActiveDigitalWallets(): XenditDigitalWallet[] {
    this.assertInitialized();
    if (!this[internal].worldState.digitalWallets) {
      return [];
    }
    return bffDigitalWalletsToPublic(
      this[internal].worldState.digitalWallets,
      this[internal].worldState.channels,
      this[internal].worldState.channelUiGroups,
      {
        options: {
          filterMinMax: false,
        },
        pairChannels: findChannelPairs(this[internal].worldState.channels),
        session: this[internal].worldState.session,
      },
    );
  }

  /**
   * @internal
   * Validates an Apple Pay merchant session via the BFF.
   *
   * Apple requires the merchant to be proven before its payment sheet appears.
   * The proof is an mTLS certificate held server-side
   * The returned object is passed straight to `completeMerchantValidation()`.
   */
  async validateApplePayMerchant(validationUrl: string): Promise<unknown> {
    this.assertInitialized();

    if (this.isMock()) {
      alert(
        "Apple Pay can't be tested end-to-end in mock mode. Test with a real session, using a device signed into an Apple sandbox tester account.",
      );
      return {};
    }

    return validateApplePaySession(
      this[internal].sdkKey,
      { validation_url: validationUrl },
      this[internal].sdkKey.sessionAuthKey,
    );
  }

  /**
   * @public
   * Creates a UI component for making payments with a digital wallet. It will contain a button to trigger the digital
   * wallet payment. If the digital wallet is not supported by the browser, it will have `display:none`.
   *
   * After the user pays using the digital wallet UI, a submission will automatically begin. Equivalent to setting
   * the channel used (using `setCurrentChannel()`), and then calling `submit()`. The same events will be fired
   * as a normal submission, see {@link XenditComponents.submit}.
   *
   * This returns a HTML Element, which you should insert into the DOM.
   */
  public createDigitalWalletComponent<T extends XenditDigitalWalletCode>(
    digitalWalletCode: T,
    digitalWalletOptions?: DigitalWalletOptions<T>,
  ): HTMLElement {
    this.assertInitialized();

    const prevComponent =
      this[internal].liveComponents.digitalWalletContainer.get(
        digitalWalletCode,
      );
    if (prevComponent) {
      this.destroyComponent(prevComponent.element);
    }

    const element = document.createElement("xendit-digital-wallet");
    element.setAttribute("translate", "no");
    element.style.setProperty("display", "none"); // initially hide the component until we know whether the digital wallet is available
    this[internal].liveComponents.digitalWalletContainer.set(
      digitalWalletCode,
      {
        element,
        options: digitalWalletOptions,
      },
    );

    this.renderDigitalWalletComponent(digitalWalletCode);

    return element;
  }

  /**
   * @internal
   * Renders an existing digital wallet component.
   */
  renderDigitalWalletComponent(
    digitalWalletCode: XenditDigitalWalletCode,
  ): void {
    this.assertInitialized();
    const component =
      this[internal].liveComponents.digitalWalletContainer.get(
        digitalWalletCode,
      );
    if (!component) return;

    render(
      createElement(XenditSessionProvider, {
        data: this[internal].worldState,
        sdk: this,
        children: createElement(DigitalWalletContainer, {
          digitalWalletCode,
          digitalWalletOptions: component.options,
        }),
      }),
      component.element,
    );
  }

  /**
   * @public
   * Returns the current payment channel.
   */
  getCurrentChannel() {
    const currentChannelCode = this[internal].currentChannelCode;
    if (!currentChannelCode) {
      return null;
    }
    return (
      this.getActiveChannels().find((ch) => {
        if (
          ch.channelCode === currentChannelCode ||
          (Array.isArray(ch.channelCode) &&
            ch.channelCode.includes(currentChannelCode))
        ) {
          return true;
        }
      }) ?? null
    );
  }

  /**
   * @public
   * Makes the given channel the current channel for submission.
   *
   * The current channel:
   *  - Is interactive if it has a form (other channel components are non-interactive)
   *  - Is used when `submit()` is called.
   *
   * Set to null to clear the current channel.
   */
  setCurrentChannel(channel: XenditPaymentChannel | null): void;
  /** @internal */
  setCurrentChannel(
    channel: XenditPaymentChannel | null,
    options: { noCache?: boolean; isOneclick?: boolean },
  ): void;
  /** @internal */
  setCurrentChannel(
    channel: XenditPaymentChannel | null,
    options: { noCache?: boolean; isOneclick?: boolean } = {},
  ): void {
    switch (this[internal].behaviorTree.bb.submissionRequested) {
      case "normal":
      case "resume":
        throw new Error(
          "Cannot change the payment channel while a submission is in progress.",
        );
      case "oneclick":
        this.abortSubmission(); // changing channels during oneclick submissions is allowed but aborts the oneclick submission
        break;
    }

    const currentChannelCode = this[internal].currentChannelCode;

    const channelCode = channel?.[internal][0].channel_code ?? null;

    if (currentChannelCode === channelCode) {
      // no change
      return;
    }

    this[internal].currentChannelCode = channelCode;

    // if channel is not null, the component must exist
    if (channel && channelCode) {
      const component =
        this[internal].liveComponents.paymentChannels.get(channelCode) ?? null;
      if (!component) {
        this.createChannelComponent(channel, { active: true, ...options });
      }
    }

    this.behaviorTreeUpdate();
    this.syncInertAttribute();
    this.renderChannelPicker();
    // the effective First Name mode depends on the current channel
    this.renderCustomerDetailsForm();
  }

  /**
   * @internal
   * Ensure all components have the correct inert attribute. This needs to be called when the current channel changes or a submission starts or ends.
   */
  syncInertAttribute() {
    const submissionType = this[internal].behaviorTree.bb.submissionRequested;

    // all channel components should have `inert` unless they are the current channel and there is no submission in progress
    // (only if the submission is a normal or resume submission, oneclick keeps it interactive)
    const needsInertAttribute =
      submissionType === "normal" || submissionType === "resume";

    const channelComponents = this[internal].liveComponents.paymentChannels;

    for (const [_, component] of channelComponents) {
      const channelCode = Array.isArray(component.channel.channelCode)
        ? component.channel.channelCode[0]
        : component.channel.channelCode;
      if (
        channelCode === this[internal].currentChannelCode &&
        !needsInertAttribute
      ) {
        if (component.element.hasAttribute("inert")) {
          component.element.removeAttribute("inert");
        }
      } else {
        component.element.setAttribute("inert", "");
      }
    }

    // lock the channel picker during submission
    const channelPicker = this[internal].liveComponents.channelPicker;
    if (channelPicker) {
      if (needsInertAttribute) {
        channelPicker.setAttribute("inert", "");
      } else {
        channelPicker.removeAttribute("inert");
      }
    }

    // lock the customer details form during submission
    const customerDetailsForm =
      this[internal].liveComponents.customerDetailsForm?.element;
    if (customerDetailsForm) {
      if (needsInertAttribute) {
        customerDetailsForm.setAttribute("inert", "");
      } else {
        customerDetailsForm.removeAttribute("inert");
      }
    }
  }

  /**
   * @internal
   * Handles events from the payment channel component.
   *  - Updates channel properties when they change.
   *  - Updates save payment method setting when it changes.
   */
  private setupUiEventsForPaymentChannel(container: HTMLElement): void {
    // update per-channel channel properties
    container.addEventListener(
      InternalChannelPropertiesChangedEvent.type,
      (_event) => {
        const event = _event as InternalChannelPropertiesChangedEvent;
        const channelCode = event.channel;
        const component =
          this[internal].liveComponents.paymentChannels.get(channelCode);
        if (!component) {
          return;
        }

        const previousChannelProperties = component.channelProperties;
        component.channelProperties = event.channelProperties;

        // the internal event can re-fire with identical data, so only forward it to merchants when something actually changed
        if (
          channelPropertiesChanged(
            previousChannelProperties ?? {},
            event.channelProperties,
          )
        ) {
          this.dispatchEvent(
            new XenditChannelPropertiesChangedEvent(
              channelCode,
              event.channelProperties,
            ),
          );
        }

        // update behavior tree (form validity may have changed)
        this.behaviorTreeUpdate();
      },
    );
  }

  /**
   * @public
   *
   * Reveals any hidden validation errors in the current channel's form. Does nothing if
   * there are no validation errors to show.
   *
   * Normally, validation errors on required fields are not shown if the user did not touch them.
   */
  showValidationErrors(): void {
    this[
      internal
    ].liveComponents.customerDetailsForm?.ref.current?.setAllFieldsTouched();

    const channelInvalidBehavior = this[internal].behaviorTree.findBehavior(
      ChannelInvalidBehavior,
    );
    if (!channelInvalidBehavior) {
      // form is not invalid
      return;
    }

    const channelCode = this[internal].currentChannelCode;
    if (!channelCode) {
      // no current channel
      return;
    }

    const component =
      this[internal].liveComponents.paymentChannels.get(channelCode);
    if (!component) {
      throw new Error(
        "Current channel is set but component is missing; this is a bug, please contact support.",
      );
    }

    const form = component.channelFormRef.current;
    form?.setAllFieldsTouched();
    const customerDetailsForm = component.customerDetailsFormRef.current;
    customerDetailsForm?.setAllFieldsTouched();
  }

  /**
   * @public
   * Creates a container element for rendering action UIs.
   *
   * For example, 3DS or QR codes.
   *
   * Create an action container before or during the action-begin event, and
   * the action UI will be rendered inside it.
   * Creating an action container during an action will throw an error.
   *
   * If no action container is created (or if the created container is removed from the DOM or is too small),
   * the SDK will create an action container (in a modal dialog) for you.
   */
  createActionContainerComponent(): HTMLElement;

  /**
   * @public
   * Creates a container element for rendering action UIs with options.
   *
   * @param options - Configuration options for the action container
   */
  createActionContainerComponent(options: ActionContainerOptions): HTMLElement;

  /**
   * @internal If isInternal is passed, it bypasses the action-in-progress check.
   **/
  createActionContainerComponent(isInternal: typeof internal): HTMLElement;

  // implementation
  createActionContainerComponent(
    optionsOrInternal?: ActionContainerOptions | typeof internal,
  ): HTMLElement {
    this.assertInitialized();

    // Type guard to check if parameter is the internal symbol
    const isInternal = optionsOrInternal === internal;
    const options = isInternal
      ? undefined
      : (optionsOrInternal as ActionContainerOptions | undefined);

    const requiresActionBehavior = this[internal].behaviorTree.findBehavior(
      PaymentEntityRequiresActionBehavior,
    );
    if (
      !isInternal &&
      requiresActionBehavior &&
      !requiresActionBehavior.canCreateActionContainer
    ) {
      throw new Error(
        "Unable to create action container; there is an action in progress. Create an action before or during the `action-begin` event.",
      );
    }

    if (this[internal].liveComponents.actionContainer) {
      this.destroyComponent(this[internal].liveComponents.actionContainer);
    }

    const container = document.createElement("xendit-action-container");
    container.setAttribute("translate", "no");

    if (options?.withCard) {
      container.setAttribute("data-with-card", options.withCard.toString());
    }

    // Apply QR code options as data attributes if provided
    if (options?.qrCode) {
      if (options.qrCode.qrCodeOnly !== undefined) {
        container.setAttribute(
          "data-qr-code-only",
          options.qrCode.qrCodeOnly.toString(),
        );
      }
    }

    this[internal].liveComponents.actionContainer = container;

    return container;
  }

  /**
   * @public
   * Creates a container element for rendering action instructions separately from the action UI.
   *
   * When this container exists, action instructions (e.g. VA payment steps, barcode payment steps)
   * will be rendered into this container instead of inline within the action component.
   *
   * This is optional. If you don't create one, instructions will be rendered inline within the
   * action container as usual.
   *
   * Create this before the `action-begin` event or during the `action-begin` event handler.
   *
   * @example
   * ```
   * const instructionsEl = components.createActionInstructionsComponent();
   * myInstructionsPanel.replaceChildren(instructionsEl);
   * ```
   */
  createActionInstructionsComponent(): HTMLElement {
    this.assertInitialized();

    const requiresActionBehavior = this[internal].behaviorTree.findBehavior(
      PaymentEntityRequiresActionBehavior,
    );
    if (
      requiresActionBehavior &&
      !requiresActionBehavior.canCreateActionContainer
    ) {
      throw new Error(
        "Unable to create action instructions container; there is an action in progress. Create it before or during the `action-begin` event.",
      );
    }

    if (this[internal].liveComponents.actionInstructionsContainer) {
      this.destroyComponent(
        this[internal].liveComponents.actionInstructionsContainer,
      );
    }

    const container = document.createElement(
      "xendit-action-instructions-container",
    );
    container.setAttribute("translate", "no");

    this[internal].liveComponents.actionInstructionsContainer = container;

    return container;
  }

  /**
   * @public
   * Destroys a component of any type created by the SDK.
   * It will be cleaned up and removed from the DOM.
   */
  destroyComponent(component: HTMLElement) {
    if (!component.tagName.startsWith("XENDIT-")) {
      throw new Error(
        "Unable to remove component; only elements created by this SDK can be destroyed.",
      );
    }

    this.forgetComponent(component);
    render(null, component);
    component.remove();
  }

  /**
   * @public
   * Destroys a component of any type created by the SDK.
   * It will become non-interactive and non-functional, but its DOM will be unchanged. (Useful for fade-out animations)
   */
  forgetComponent(component: HTMLElement): void {
    if (!component.tagName.startsWith("XENDIT-")) {
      throw new Error(
        "Unable to remove component; only elements created by this SDK can be destroyed.",
      );
    }

    component.setAttribute("inert", "true");

    if (this[internal].liveComponents.channelPicker === component) {
      this[internal].liveComponents.channelPicker = null;
      return;
    }

    for (const [channelCode, c] of this[internal].liveComponents
      .paymentChannels) {
      if (c.element === component) {
        this[internal].liveComponents.paymentChannels.delete(channelCode);
        if (this[internal].currentChannelCode === channelCode) {
          this.setCurrentChannel(null);
        }
        return;
      }
    }

    if (
      this[internal].liveComponents.customerDetailsForm?.element === component
    ) {
      this[internal].liveComponents.customerDetailsForm = null;
      return;
    }

    if (this[internal].liveComponents.actionContainer === component) {
      this[internal].liveComponents.actionContainer = null;
      return;
    }

    if (
      this[internal].liveComponents.actionInstructionsContainer === component
    ) {
      this[internal].liveComponents.actionInstructionsContainer = null;
      return;
    }

    for (const [channelCode, c] of this[internal].liveComponents
      .digitalWalletContainer) {
      if (c.element === component) {
        this[internal].liveComponents.digitalWalletContainer.delete(
          channelCode,
        );
        return;
      }
    }

    throw new Error(
      "Unable to remove component; component not found. It may have already been destroyed.",
    );
  }

  /**
   * @public
   * Submit, makes a payment or saves a payment method for the current payment channel.
   *
   * Call this when your submit button is clicked. Listen to the events to know the status:
   *  - `submission-begin` and `submission-end` to know when submission is in progress (you should disable your UI during this time). Submission-end also provides a reason.
   *  - `action-begin` and `action-end` to know when user action is in progress
   *  - `will-redirect` when the user will be redirected to another page
   *  - `payment-[request|token]-[created|discarded]` informs you of the ID of the resource we create on the backend, and if/when it is discarded
   *  - `session-complete` when the payment request or token is successfully created (you should redirect the user to your confirmation page)
   *  - `session-expired-or-canceled` can happen at any time, but it's likely to happen on submission if the session expired or was cancelled during checkout
   *  - `submission-not-ready` fires before `submission-begin` to indicate that you cannot submit while a submission is in progress
   *
   * When a submission fails, you can try again by calling `submit()` again.
   * (The `session-expired-or-canceled` and `fatal-error` events are fatal, submission failure is normal and recoverable)
   *
   * This corresponds to the endpoints:
   *  - `POST /v3/payment_requests` for PAY sessions
   *  - `POST /v3/payment_tokens` for SAVE sessions
   */
  submit() {
    this.assertInitialized();

    const sessionActiveBehavior = this[internal].behaviorTree.findBehavior(
      SessionActiveBehavior,
    );
    if (!sessionActiveBehavior) {
      throw new Error(
        "Unable to submit; the session is not in the active state. Listen to the `session-complete` and `session-expired-or-canceled` events and display success or failure states accordingly.",
      );
    }

    const channelCode = this[internal].currentChannelCode;
    if (!channelCode) {
      throw new Error(
        "Unable to submit; there is no current payment channel. Create a payment component with `createChannelComponent` or make an existing one active with `setCurrentChannel`.",
      );
    }

    const component =
      this[internal].liveComponents.paymentChannels.get(channelCode);
    if (!component) {
      throw new Error(
        "Current channel is set but component is missing; this is a bug, please contact support.",
      );
    }

    // ensure if user submits in invalid state, errors are visible
    this.showValidationErrors();

    const channelInvalidBehavior = this[internal].behaviorTree.findBehavior(
      ChannelInvalidBehavior,
    );
    if (channelInvalidBehavior) {
      // TODO: telemetry for validation error
      throw new Error(
        "Unable to submit; the form for the current channel has errors. Listen to the `submission-ready` and `submission-not-ready` events, do not allow submission while in the not-ready state.",
      );
    }

    if (this[internal].behaviorTree.bb.submissionRequested !== false) {
      throw new Error(
        "Unable to submit; a submission is already in progress. Listen to the `submission-ready` and `submission-not-ready` events, do not allow submission while in the not-ready state.",
      );
    }

    const channelValidBehavior =
      this[internal].behaviorTree.findBehavior(ChannelValidBehavior);
    if (!channelValidBehavior) {
      throw new Error(
        "Unable to submit; the SDK is not in a valid state for submission. Listen to the `submission-ready` and `submission-not-ready` events, do not allow submission while in the not-ready state.",
      );
    }

    this[internal].behaviorTree.bb.submissionRequested = "normal";
    this.behaviorTreeUpdate();

    this.syncInertAttribute();
  }

  /**
   * @internal
   * Submits a oneclick payment.
   */
  submitOneclick() {
    this.assertInitialized();

    this[internal].behaviorTree.bb.submissionRequested = "oneclick";
    this.behaviorTreeUpdate();

    this.syncInertAttribute();
  }

  /**
   * @internal
   * Submits a digital wallet payment.
   */
  submitDigitalWallet(
    digitalWalletCode: XenditDigitalWalletCode,
    channel: XenditPaymentChannel,
    channelProperties: ChannelProperties,
    savePaymentMethod: boolean,
    /** Just before submission, immediently fail with this error */
    instantSubmissionError: SubmissionError | null = null,
    /** For gpay ewallets, don't actually submit, just wait for an update */
    useFakeSubmissionFlow: boolean = false,
  ) {
    this.assertInitialized();

    // the session expired on the client, don't start a payment
    if (this.getSessionStatus() !== "ACTIVE") {
      return;
    }

    this.setCurrentChannel(null);

    this[internal].currentDigitalWalletSubmission = {
      digitalWalletCode,
      channelCode: channel[internal][0].channel_code,
      channelProperties,
      channelData: {
        isOneclick: false,
        savePaymentMethod,
        cardDetails: null,
        paymentOptions: null,
        customerDetails: null,
        cardBin: null,
      },
      instantSubmissionError,
      useFakeSubmissionFlow,
    };

    this.addEventListener(
      XenditSubmissionEndEvent.type,
      () => {
        this[internal].currentDigitalWalletSubmission = null;
        this.behaviorTreeUpdate();
      },
      { once: true },
    );

    this[internal].behaviorTree.bb.submissionRequested = "normal";
    this.behaviorTreeUpdate();

    this.syncInertAttribute();
  }

  /**
   * @public
   * Cancels a submission.
   *
   * If a submission is in-flight, the request is cancelled. If an action is in progress,
   * the action is aborted. Any active PaymentRequest or PaymentToken is abandoned.
   *
   * Does nothing if there is no active submission.
   */
  abortSubmission() {
    if (!this[internal].worldState) {
      return; // don't throw on useless abort, users might abort to cleanup regardless of current status
    }

    if (this[internal].behaviorTree.bb.submissionRequested === false) {
      return; // no submission in progress
    }

    // if we're in a oneclick submission also clear the active channel
    const isOneClick =
      this[internal].behaviorTree.bb.submissionRequested === "oneclick";

    this[internal].behaviorTree.bb.submissionRequested = false;
    this.behaviorTreeUpdate();

    // in oneclick mode, also clear the channel
    // do this afterwards, in a separate update so everything happens in the right order
    if (isOneClick) this.setCurrentChannel(null);
  }

  /**
   * @public
   * Completes a payment in test mode.
   *
   * The session must be in test mode, and the session type must be PAY, and
   * the sdk must have an in-progress action, and the channel must be a QR, VA, or OTC channel.
   *
   * @example
   * ```
   * components.addEventListener("action-begin", () => {
   *   components.simulatePayment();
   * });
   * ```
   */
  simulatePayment() {
    this.assertInitialized();

    if (this[internal].worldState.session.session_type !== "PAY") {
      throw new Error(
        'Unable to simulate payment, the session type is not "PAY".',
      );
    }

    const requiresActionBehavior = this[internal].behaviorTree.findBehavior(
      PaymentEntityRequiresActionBehavior,
    );
    if (!requiresActionBehavior) {
      throw new Error(
        "Unable to simulate payment; there is no action in progress. You can simulate payments any time between the `action-begin` and `action-end` events.",
      );
    }

    const paymentEntity = this[internal].worldState.paymentEntity;
    if (!paymentEntity) {
      throw new Error(
        "The PeRequiresActionBehavior is present but there is no payment entity. This is a bug, please contact support.",
      );
    }

    const channel = this.findChannel(paymentEntity.entity.channel_code);

    if (!channel) {
      throw new Error(
        "Channel not found; this is a bug, please contact support.",
      );
    }

    const action = findBestAction(paymentEntity.entity.actions);
    if (!action || !canBeSimulated(action)) {
      throw new Error(
        "Unable to simulate payment; the action does not support simulation.",
      );
    }

    this[internal].behaviorTree.bb.simulatePaymentRequested = true;
    this.behaviorTreeUpdate();
  }

  /**
   * @public
   * Request an immediate poll for session status. Useful for handling payment
   * affirmation (e.g. I have made the payment) by the user. The session must still
   * be active.
   *
   * @example
   * ```
   * function onUserAffirmPayment() {
   *   components.pollImmediately();
   * }
   * ```
   */
  pollImmediately() {
    this.assertInitialized();

    if (this.getSessionStatus() !== "ACTIVE") {
      throw new Error(
        "Unable to poll immediately; the session is not longer active.",
      );
    }

    this[internal].behaviorTree.bb.pollImmediatelyRequested = true;
    this.behaviorTreeUpdate();
  }

  /**
   * @public
   * Redirects the user to the Session's success_return_url or cancel_return_url, depending on the session's current state.
   * Does not fire the `will-redirect` event.
   *
   * Throws an error if the session is not in an appropriate state, or if the return url is not set.
   */
  redirectToReturnUrl() {
    this.assertInitialized();

    const status = this.getSessionStatus();
    let url: string | undefined;
    switch (status) {
      case "COMPLETED": {
        url = this[internal].worldState.session.success_return_url;
        if (!url) {
          throw new Error("The success_return_url property is not set");
        }
        break;
      }
      case "CANCELED":
      case "EXPIRED": {
        url = this[internal].worldState.session.cancel_return_url;
        if (!url) {
          throw new Error("The cancel_return_url property is not set");
        }
        break;
      }
      case "ACTIVE":
      case "PENDING": {
        throw new Error(
          "Can't redirect to the return url until the session is completed, expired, or canceled.",
        );
      }
      default: {
        throw new Error(
          "Invalid session status; this is a bug, please contact support.",
        );
      }
    }

    this[internal].telemetry.expectingRedirectAway = true;
    getTelemetry(this).append(TelemetryEvents.RedirectAway(true, status));
    window.location.href = url;
  }

  /**
   * @internal
   * TODO: remove this, it's for debugging
   */
  getState() {
    const channelCode = this[internal].currentChannelCode;
    const component = this[internal].liveComponents.paymentChannels.get(
      channelCode ?? "",
    );
    return {
      channelCode,
      channelProperties: component?.channelProperties || null,
      behaviorTree: this[internal].behaviorTree,
    };
  }

  /**
   * @internal
   * Returns the current world state.
   */
  getInternalState() {
    return this[internal].worldState;
  }

  /**
   * @public
   * The `init` event lets you know when the session data has been loaded.
   *
   * The `createChannelPickerComponent` method can be called before this event, but
   * most other functionaility needs to wait for this event.
   *
   * @example
   * ```
   * components.addEventListener("init", () => {
   *   components.getSession();
   * });
   * ```
   */
  addEventListener(
    name: "init",
    listener: XenditEventListener<XenditInitEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * The `submission-ready` and `submission-not-ready` events let you know when submission should be available.
   * If ready, you can call `submit()` to begin the payment or token creation process.
   *
   * "submission-ready" means a channel has been selected, and all required fields are populated,
   * and all fields are valid.
   *
   * Use this to enable/disable your submit button.
   *
   * @example
   * ```
   * components.addEventListener("submission-ready", () => {
   *   submitButton.disabled = false;
   * });
   * components.addEventListener("submission-not-ready", () => {
   *   submitButton.disabled = true;
   * });
   * ```
   */
  addEventListener(
    name: "submission-ready",
    listener: XenditEventListener<XenditReadyEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(
    name: "submission-not-ready",
    listener: XenditEventListener<XenditReadyEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * The `submission-begin` and `submission-end` events let you know when a submission is in progress.
   *
   * Use this to disable your UI while submission is in progress.
   *
   * In the case of successful submission, `submission-end` will be followed by `session-complete`.
   * In the case of failed submission, the SDK will return to the ready state and you can try submitting again.
   */
  addEventListener(
    name: "submission-begin",
    listener: XenditEventListener<XenditSubmissionBeginEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(
    name: "submission-resume",
    listener: XenditEventListener<XenditSubmissionResumeEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(
    name: "submission-end",
    listener: XenditEventListener<XenditSubmissionEndEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * The events `payment-request-created`, `payment-token-created`, `payment-request-discarded`, and `payment-token-discarded`
   * let you know when a payment request or payment token has been created (as part of a submission) or
   * discarded (by cancelling or failing a submission).
   */
  addEventListener(
    name: "payment-request-created",
    listener: XenditEventListener<XenditPaymentRequestCreatedEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(
    name: "payment-token-created",
    listener: XenditEventListener<XenditPaymentTokenCreatedEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(
    name: "payment-request-discarded",
    listener: XenditEventListener<XenditPaymentRequestDiscardedEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(
    name: "payment-token-discarded",
    listener: XenditEventListener<XenditPaymentTokenDiscardedEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * The `action-begin` and `action-end` events let you know when a user action is in progress.
   *
   * After submission, an action may be required (e.g. 3DS, redirect, QR code, etc.).
   * The SDK will control the UI for actions, you don't need to do anything.
   *
   * Avoid changing any application state while an action is in progress as it may be
   * confusing for the user or interrupt their payment attempt.
   *
   * `action-end` is fired after the action is done, successfully or not. Note that users can
   * voluntarily dismiss actions.
   */
  addEventListener(
    name: "action-begin",
    listener: XenditEventListener<XenditActionBeginEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;
  addEventListener(
    name: "action-end",
    listener: XenditEventListener<XenditActionEndEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * Event handler called just before the user is redirected to a third party site to
   * complete the payment.
   *
   * Since redirects are actions, this will always be preceded by an `action-begin` event.
   */
  addEventListener(
    name: "will-redirect",
    listener: XenditEventListener<XenditWillRedirectEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * Event handler called on success.
   * The payment has been made and/or the token has been created.
   */
  addEventListener(
    name: "session-complete",
    listener: XenditEventListener<XenditSessionCompleteEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * Event handler called when the session has expired or been cancelled.
   */
  addEventListener(
    name: "session-expired-or-canceled",
    listener: XenditEventListener<XenditSessionExpiredOrCanceledEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * Event handler called on pending state. You should show a pending UI in response to this event.
   *
   * The pending state means an associated payment request or token will take some time to complete.
   * No other payment attempts can be made while in the pending state.
   *
   * This occurs for payments requiring manual confirmation, e.g. FPX business payments.
   *
   * The pending state usually occurs after a submission-end event.
   * This event will also be fired if the SDK is initialized and the session is already pending.
   */
  addEventListener(
    name: "session-pending",
    listener: XenditEventListener<XenditSessionPendingEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * Event handler called when exiting the pending state.
   *
   * After the pending state, the session may be in the active state, allowing further attempts, or
   * it may be completed or expired/canceled, in which case the respective event will be fired immediently after this one.
   */
  addEventListener(
    name: "session-not-pending",
    listener: XenditEventListener<XenditSessionNotPendingEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * Event handler called when something unrecoverable has happened. You should create a new
   * session and a new SDK instance.
   */
  addEventListener(
    name: "fatal-error",
    listener: XenditEventListener<XenditFatalErrorEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * If using CARDS, fired whenever the BIN changes. This will be either a 6 or 8 digit string depending on the detected card brand.
   */
  addEventListener(
    name: "card-bin-changed",
    listener: XenditEventListener<XenditCardBinChangedEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * Fired whenever the channel's properties change.
   */
  addEventListener(
    name: "channel-properties-changed",
    listener: XenditEventListener<XenditChannelPropertiesChangedEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * Fired whenever the current channel changes. `channelCode` is null when the current channel is cleared.
   * Use `getCurrentChannel()` to get the full channel.
   */
  addEventListener(
    name: "current-channel-changed",
    listener: XenditEventListener<XenditCurrentChannelChangedEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * Fired whenever `willSavePaymentMethod` changes. True if the payment method will be saved on submission, false otherwise.
   */
  addEventListener(
    name: "will-save-payment-method",
    listener: XenditEventListener<XenditWillSavePaymentMethodEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * Fired whenever a customer details form value changes. Contains all current values.
   */
  addEventListener(
    name: "customer-details-changed",
    listener: XenditEventListener<XenditCustomerDetailsChangedEvent>,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @public
   * Fallback overload.
   */
  addEventListener<K extends keyof XenditEventMap>(
    type: K,
    listener: (this: XenditComponents, ev: XenditEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @internal
   * Implementation.
   */
  addEventListener(
    type: string,
    listener: unknown,
    options?: boolean | AddEventListenerOptions,
  ): void {
    this[internal].eventListenersPresent.set(type, true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return super.addEventListener(type, listener as any, options);
  }

  /**
   * @public
   * Fallback overload.
   */
  removeEventListener<K extends keyof XenditEventMap>(
    type: K,
    listener: (this: XenditComponents, ev: XenditEventMap[K]) => void,
    options?: boolean | AddEventListenerOptions,
  ): void;

  /**
   * @internal
   * Implementation.
   */
  removeEventListener(
    type: string,
    listener: unknown,
    options?: boolean | AddEventListenerOptions,
  ): void {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return super.removeEventListener(type, listener as any, options);
  }

  /**
   * @public
   */
  static amountFormat = amountFormat;
}

/**
 * @public
 * Test version of XenditComponents that uses mock data instead of API calls.
 * Use this class for testing and development purposes.
 *
 * The componentsSdkKey option is ignored.
 *
 * @example
 * ```
 * const testSdk = new XenditComponentsTest({});
 * ```
 */
export class XenditComponentsTest extends XenditComponents {
  /**
   * @internal
   * The mock to apply on the next poll.
   */
  public nextMockUpdate: BffPollResponse | null = null;

  /**
   * @public
   * Test SDK ignores componentsSdkKey and uses a mock key.
   */
  constructor(
    options: Omit<XenditComponentsOptions, "componentsSdkKey"> & {
      componentsSdkKey?: string;
    },
  ) {
    super({
      ...options,
      componentsSdkKey: makeTestSdkKey(),
    });

    // internal event listeners
    (this as EventTarget).addEventListener(
      InternalScheduleMockUpdateEvent.type,
      this.setNextMockUpdate.bind(this),
    );
  }

  /**
   * @internal
   * Override to use test data instead of making API calls
   */
  protected async initializeAsync(): Promise<void> {
    // Start loading libphonenumber-js in the background (same as the real initializeAsync)
    preloadLibphonenumber();

    // Simulate network delay and prevent firing the init event before the constructor returns
    await sleep(MOCK_NETWORK_DELAY_MS);

    // Always use test data for this class
    const bff = (await import("./data/test-data")).makeTestBffData();
    const interceptChannelsFn =
      this[internal].options.interceptChannelConfig ?? ((config) => config);
    const intercepted = interceptChannelsFn({
      channels: removeBlockedChannels(bff.channels),
      channel_ui_groups: bff.channel_ui_groups,
    });
    bff.channels = intercepted.channels;
    bff.channel_ui_groups = intercepted.channel_ui_groups;

    // load locale data
    const localeDataPromise = loadLocale(bff.session.locale);

    // Wait for libphonenumber-js and locale data so fields can assume they are loaded
    await Promise.all([getLibphonenumber(), localeDataPromise]);

    // telemetry
    const availableChannels = getChannelCodesForTelemetry(
      bff.session,
      bff.channels,
      null,
    );
    getTelemetry(this).appendAndPushScope(
      TelemetryEvents.Loaded(true, availableChannels),
    );

    // Update internal data
    this.dispatchEvent(
      new InternalUpdateWorldState({
        business: bff.business,
        customer: bff.customer,
        session: bff.session,
        channels: bff.channels,
        channelUiGroups: bff.channel_ui_groups,
        digitalWallets: bff.digital_wallets ?? null,
        paymentEntity: null,
        sessionTokenRequestId: null,
        succeededChannel: null,
        experiments: bff.experiments,
        settings: bff.settings,
      } satisfies WorldState),
    );
  }

  /**
   * @internal
   * Indicates that this is a mock SDK.
   */
  public isMock(): boolean {
    return true;
  }

  /**
   * @internal
   * Sets the next mock update to use.
   */
  setNextMockUpdate(_event: Event): void {
    const event = _event as InternalScheduleMockUpdateEvent;
    this.nextMockUpdate = event.mockData;
  }
}

/**
 * @public
 * Formats a currency value according to the currency's conventions.
 *
 * e.g.
 * ```
 * USD 1000 -> "$1,000"
 * USD 1000.5 -> "$1,000.50"
 * IDR 1000000 -> "Rp1.000.000"
 * PHP 1000 -> "₱1,000.00"
 * ```
 */
export function amountFormat(amount: number, currency: string): string {
  return _amountFormat(amount, currency);
}

// re-exports
export type { ChannelProperties, ChannelPropertyPrimative, Locale };
