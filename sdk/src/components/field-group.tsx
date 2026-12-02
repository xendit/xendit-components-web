import { useState, useLayoutEffect, useRef, useContext } from "preact/hooks";
import { ChannelFormField, ChannelProperties } from "../backend-types/channel";
import Field from "./field";
import classNames from "classnames";
import { formFieldId, formFieldName } from "../utils";
import { internal } from "../internal";
import { useSdk } from "./session-provider";
import { getLocalizedErrorMessage } from "../localization";
import { channelPropertyFieldValidate } from "../validation";
import { getCardDetailsForCurrentCardNumber } from "../utils-channel-properties";
import {
  InternalPopulateFieldForSimulationEvent,
  InternalSetFieldTouchedEvent,
} from "../private-event-types";
import {
  resolveSimulationFieldValue,
  Scenarios,
} from "../data/simulation-scenarios";
import {
  FormSimulationHelper,
  FormSimulationHelperPopover,
  FormSimulationRoot,
  FormSimulationTrigger,
} from "./form-simulation-helper";
import {
  IframeRegistryContext,
  IframeRegistryProvider,
} from "./iframe-registry";
import { useChannel, useChannelComponentData } from "./channel-root";
import { FunctionComponent } from "preact";

const CSS_CLASSES = {
  BOTTOM_LEFT_0: "field-radius-bl-0",
  BOTTOM_RIGHT_0: "field-radius-br-0",
  TOP_LEFT_0: "field-radius-tl-0",
  TOP_RIGHT_0: "field-radius-tr-0",
  COLLAPSE_RIGHT: "field-collapse-r",
  COLLAPSE_LEFT: "field-collapse-l",
  COLLAPSE_TOP: "field-collapse-t",
  COLLAPSE_BOTTOM: "field-collapse-b",
} as const;

interface Props {
  fieldGroup: ChannelFormField[];
  groupIndex: number;
  handleFieldChanged: (isInitial?: boolean) => void;
  channelProperties: ChannelProperties | null;
  simulationScenarios?: Scenarios | null;
}

/**
 * Computes a field's position within its group from the spans of all fields
 * in the group.
 */
export const calculateFieldPosition = (
  fieldGroupSpans: number[],
  groupRowCount: number,
  index: number,
) => {
  const fieldPositionBySpan = fieldGroupSpans
    .slice(0, index)
    .reduce((agg, span) => agg + span, 0);
  const fieldRow = index === 0 ? 0 : Math.floor(fieldPositionBySpan / 2);
  const fieldColumn = fieldPositionBySpan % 2;
  const isLastRow = fieldRow === groupRowCount - 1;

  return { fieldPositionBySpan, fieldRow, fieldColumn, isLastRow };
};

/**
 * Returns the corner-radius and border-collapse classes for a field, based on
 * its position within its group.
 */
export const getFieldClassNames = (
  fieldGroupSpans: number[],
  groupRowCount: number,
  field: Pick<ChannelFormField, "span">,
  index: number,
  position: ReturnType<typeof calculateFieldPosition>,
) => {
  const { fieldPositionBySpan, fieldRow, fieldColumn, isLastRow } = position;
  return classNames({
    [CSS_CLASSES.BOTTOM_LEFT_0]:
      groupRowCount > fieldRow + 1 || fieldPositionBySpan % 2 === 1,
    [CSS_CLASSES.BOTTOM_RIGHT_0]: !!fieldGroupSpans[index + 1],
    [CSS_CLASSES.TOP_LEFT_0]: index > 0,
    [CSS_CLASSES.TOP_RIGHT_0]:
      !(fieldRow === 0 && fieldColumn === 1) &&
      !(fieldRow === 0 && fieldColumn === 0 && field.span === 2),
    [CSS_CLASSES.COLLAPSE_RIGHT]: field.span === 1 && fieldColumn === 0,
    [CSS_CLASSES.COLLAPSE_LEFT]: field.span === 1 && fieldColumn === 1,
    [CSS_CLASSES.COLLAPSE_TOP]: fieldPositionBySpan >= 2,
    [CSS_CLASSES.COLLAPSE_BOTTOM]: !isLastRow,
  });
};

const FieldGroup = ({
  fieldGroup,
  groupIndex,
  handleFieldChanged,
  channelProperties,
  simulationScenarios,
}: Props) => {
  const { t } = useSdk();
  const channelComponentData = useChannelComponentData();
  const channel = useChannel();

  const groupContainerRef = useRef<HTMLDivElement>(null);

  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>(
    {},
  );

  const fieldGroupSpans = fieldGroup.map((f) => f.span);
  const groupRowCount = Math.ceil(
    fieldGroup.reduce((agg, field) => agg + field.span, 0) / 2,
  );

  useLayoutEffect(() => {
    const containerElement = groupContainerRef.current;
    if (!containerElement) return;
    function listener(event: InternalSetFieldTouchedEvent) {
      // when a field is touched, add it to touched state
      const name = (event.target as HTMLInputElement).name;
      setTouchedFields((prev) => ({
        ...prev,
        [name]: true,
      }));
    }
    containerElement.addEventListener(
      InternalSetFieldTouchedEvent.type,
      listener,
    );
    return () => {
      containerElement.removeEventListener(
        InternalSetFieldTouchedEvent.type,
        listener,
      );
    };
  }, []);

  // returns a map of field name to error message, for each invalid field in the group
  const getFieldErrors = () => {
    const errors: Record<string, string> = {};

    for (const field of fieldGroup) {
      if (!touchedFields[formFieldName(field)]) {
        // field not touched yet, skip validation
        // (this prevents showing validation errors too eagerly while the user is typing)
        continue;
      }

      const err = channelPropertyFieldValidate(field, channelProperties ?? {});
      if (!err) {
        // ok, no error
        continue;
      }

      errors[formFieldName(field)] =
        getLocalizedErrorMessage(t, err, field) ?? "";
    }

    // brand mismatch check for credit_card_number
    for (const field of fieldGroup) {
      if (field.type.name !== "credit_card_number") continue;
      if (!touchedFields[formFieldName(field)]) continue;
      if (errors[formFieldName(field)] !== undefined) continue;

      const allowedBrands = channel?.card?.brands;
      const schemes = getCardDetailsForCurrentCardNumber(
        channelProperties,
        channelComponentData,
      )?.schemes;
      if (allowedBrands?.length && schemes?.length) {
        if (!schemes.some((s) => allowedBrands.some((b) => b.name === s))) {
          errors[formFieldName(field)] =
            getLocalizedErrorMessage(
              t,
              { localeKey: "validation.card_brand_not_allowed" },
              field,
            ) ?? "";
        }
      }
    }

    return errors;
  };

  const fieldErrors = getFieldErrors();
  const hasError = Object.keys(fieldErrors).length > 0;

  // render first error and ignore the rest
  const error = hasError ? (
    <span className="xendit-error-message xendit-text-12">
      {Object.values(fieldErrors)[0]}
    </span>
  ) : null;

  return (
    <IframeRegistryProvider>
      <div className="xendit-channel-form-field-group">
        <div className="xendit-channel-form-field-group-label-container">
          <label
            htmlFor={formFieldId(fieldGroup[0])}
            className="xendit-text-14"
          >
            {fieldGroup[0].group_label ?? fieldGroup[0].label ?? ""}
          </label>
          {simulationScenarios ? (
            <FormSimulationHelperWrapper
              simulationScenarios={simulationScenarios}
              fieldGroup={fieldGroup}
            />
          ) : null}
        </div>
        <div
          ref={groupContainerRef}
          key={groupIndex}
          className={`xendit-form-field-group ${error ? "invalid" : ""}`}
        >
          {fieldGroup.map((field, index) => {
            const position = calculateFieldPosition(
              fieldGroupSpans,
              groupRowCount,
              index,
            );
            const className = getFieldClassNames(
              fieldGroupSpans,
              groupRowCount,
              field,
              index,
              position,
            );

            return (
              <Field
                className={className}
                key={index}
                field={field}
                onChange={handleFieldChanged}
                invalid={fieldErrors[formFieldName(field)] !== undefined}
              />
            );
          })}
        </div>
        {error}
      </div>
    </IframeRegistryProvider>
  );
};

const FormSimulationHelperWrapper: FunctionComponent<{
  simulationScenarios: Scenarios;
  fieldGroup: ChannelFormField[];
}> = ({ simulationScenarios, fieldGroup }) => {
  const iframeRegistry = useContext(IframeRegistryContext);
  const sdk = useSdk();
  const { t } = sdk;

  const canUseSecureIframe = Boolean(
    sdk[internal].sdkKey.publicKey && sdk[internal].sdkKey.signature,
  );

  return (
    <FormSimulationHelper
      scenarios={simulationScenarios}
      onSelect={(scenarioName) => {
        const scenario = simulationScenarios.scenarios.find(
          (s) => s.name === scenarioName,
        );
        if (!scenario?.values) return;

        // when a scenario is selected, set the values of the scenario to the fields
        for (const [fieldName, value] of Object.entries(scenario.values)) {
          const field = fieldGroup.find((f) => formFieldName(f) === fieldName);
          if (!field) continue;

          const isCreditCardField =
            field.type.name === "credit_card_number" ||
            field.type.name === "credit_card_expiry" ||
            field.type.name === "credit_card_cvn";
          if (!isCreditCardField) continue;

          if (canUseSecureIframe) {
            // secure iframe fields resolve the scenario to a concrete value
            // internally, so we only forward the scenario name
            iframeRegistry?.postMessageToIframe(fieldName, {
              type: "xendit-iframe-populate-for-simulation",
              scenario: value,
            });
          } else {
            // non-iframe fields have no iframe to resolve the scenario, so we
            // resolve the concrete value here and populate the input directly
            const resolvedValue = resolveSimulationFieldValue(
              value,
              field.type.name,
            );
            if (resolvedValue === null) continue;

            const input = document.getElementById(formFieldId(field));
            input?.dispatchEvent(
              new InternalPopulateFieldForSimulationEvent(resolvedValue),
            );
          }
        }
      }}
    >
      <FormSimulationRoot>
        <FormSimulationTrigger>
          <div className="xendit-text-12 xendit-text-semibold xendit-text-link">
            {t("simulation.simulate_scenario")}
          </div>
        </FormSimulationTrigger>
        <FormSimulationHelperPopover />
      </FormSimulationRoot>
    </FormSimulationHelper>
  );
};

export default FieldGroup;
