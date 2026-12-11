import { BffPollResponse } from "./backend-types/common";
import type { CustomerDetailsValues } from "./customer-fields";
import {
  ChannelComponentData,
  UpdatableWorldState,
  WorldState,
} from "./public-sdk";

/**
 * @internal
 * Event fired when a session / paymentEntity / etc is changed.
 *
 * Fire this on the sdk instance.
 * ! Don't fire this from within a react render
 */
export class InternalUpdateWorldState extends Event {
  static type = "xendit-update-world-state" as const;

  constructor(public data: WorldState | UpdatableWorldState) {
    super(InternalUpdateWorldState.type, { bubbles: false });
  }
}

/**
 * @internal
 * Event fired when a session / paymentEntity / etc is changed.
 *
 * Fire this on the sdk instance.
 * ! Don't fire this from within a react render
 */
export class InternalUpdateChannelComponentData extends Event {
  static type = "xendit-update-channel-component-data" as const;

  constructor(
    public channelCode: string,
    public data: Partial<ChannelComponentData>,
  ) {
    super(InternalUpdateChannelComponentData.type, { bubbles: false });
  }
}

/**
 * @internal
 * Event fired when the user changes a value in the customer details form.
 *
 * Fire this on the sdk instance.
 * ! Don't fire this from within a react render
 */
export class InternalUpdateCustomerDetailsValues extends Event {
  static type = "xendit-update-customer-details-values" as const;

  constructor(public values: CustomerDetailsValues) {
    super(InternalUpdateCustomerDetailsValues.type, { bubbles: false });
  }
}

/**
 * @internal
 * Marks it as touched, causing it to reveal validation errors.
 *
 * Fire this on the input to mark as touched.
 * Safe to fire from within a react render.
 */
export class InternalSetFieldTouchedEvent extends Event {
  static type = "xendit-internal-set-field-touched" as const;

  constructor() {
    super(InternalSetFieldTouchedEvent.type, { bubbles: true });
  }
}

/**
 * @internal
 * Schedules a behavior tree update.
 *
 * Fire this on the sdk instance.
 * Safe to fire from within a react render.
 * ! Be careful to avoid infinite loops.
 */
export class InternalBehaviorTreeUpdateEvent extends Event {
  static type = "xendit-internal-behavior-tree-update" as const;

  constructor() {
    super(InternalBehaviorTreeUpdateEvent.type, {});
  }
}

/**
 * @internal
 * Schedule a rerender of all components on the next tick.
 *
 * Fire this on the sdk instance.
 * ! Don't fire this from within a react render
 */
export class InternalNeedsRerenderEvent extends Event {
  static type = "xendit-internal-needs-rerender" as const;

  constructor() {
    super(InternalNeedsRerenderEvent.type, {});
  }
}

/**
 * @internal
 * Set the contents of the next mock poll response. Replaces any other pending scheduled mock update.
 *
 * Fire this on the sdk instance.
 * Safe to fire from within a react render.
 */
export class InternalScheduleMockUpdateEvent extends Event {
  static type = "xendit-internal-schedule-mock-update" as const;

  constructor(public mockData: BffPollResponse | null) {
    super(InternalScheduleMockUpdateEvent.type, {});
  }
}

/**
 * @internal
 * Populate a non-iframe credit card field with a value for simulation.
 *
 * This is the non-iframe counterpart to the "xendit-iframe-populate-for-simulation"
 * message that is posted to secure iframe fields. The field component listens for
 * this event on its input and applies the value through its normal formatting path.
 *
 * Fire this on the field's input element.
 * Safe to fire from within a react render.
 */
export class InternalPopulateFieldForSimulationEvent extends Event {
  static type = "xendit-internal-populate-field-for-simulation" as const;

  constructor(public value: string) {
    super(InternalPopulateFieldForSimulationEvent.type, { bubbles: false });
  }
}

/**
 * @internal
 * Same as XenditSubmissionEndEvent but fired in oneclick mode.
 */
export class InternalOneclickSubmissionEndEvent extends Event {
  static type = "xendit-oneclick-submission-end" as const;

  constructor(
    public reason: string,
    public userErrorMessage?: string[],
    public developerErrorMessage?: {
      type: "NETWORK_ERROR" | "ERROR" | "FAILURE";
      code: string;
    },
  ) {
    super(InternalOneclickSubmissionEndEvent.type, {});
  }
}
