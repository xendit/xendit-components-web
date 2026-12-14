import { forwardRef } from "preact/compat";
import {
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from "preact/hooks";
import { ChannelFormField, FieldType } from "../backend-types/channel";
import {
  CustomerDetailsPlan,
  CustomerDetailsValues,
  CustomerFieldKey,
  CustomerFieldPlanField,
  CustomerFieldPlanGroup,
  EMPTY_CUSTOMER_DETAILS_VALUES,
  getIsoCountryCodes,
  validateCustomerField,
} from "../customer-fields";
import { getLocalizedErrorMessage, LocaleKey } from "../localization";
import { InternalSetFieldTouchedEvent } from "../private-event-types";
import { formFieldId } from "../utils";
import Field from "./field";
import { calculateFieldPosition, getFieldClassNames } from "./field-group";
import { useSdk } from "./session-provider";

export interface CustomerDetailsFormHandle {
  setAllFieldsTouched: () => void;
}

type Props = {
  plan: CustomerDetailsPlan;
  values: CustomerDetailsValues;
  onChange: (values: CustomerDetailsValues) => void;
};

const FIELD_TYPES: Record<CustomerFieldKey, FieldType> = {
  given_names: { name: "text", max_length: 255, autocomplete: "given-name" },
  surname: { name: "text", max_length: 255, autocomplete: "family-name" },
  email: { name: "email" },
  phone_number: { name: "phone_number" },
  street_line1: {
    name: "text",
    max_length: 255,
    autocomplete: "address-line1",
  },
  city: { name: "text", max_length: 255, autocomplete: "address-level2" },
  province_state: {
    name: "text",
    max_length: 255,
    autocomplete: "address-level1",
  },
  postal_code: { name: "postal_code" },
  country: { name: "country" },
};

export const CustomerDetailsForm = forwardRef<CustomerDetailsFormHandle, Props>(
  ({ plan, values, onChange }, ref) => {
    const { t } = useSdk();
    const formRef = useRef<HTMLFormElement>(null);
    const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>(
      {},
    );

    useImperativeHandle(ref, () => ({
      setAllFieldsTouched() {
        const touched: Record<string, boolean> = {};
        for (const group of plan.groups) {
          for (const field of group.fields) touched[field.key] = true;
        }
        setTouchedFields(touched);
      },
    }));

    useLayoutEffect(() => {
      const formElement = formRef.current;
      if (!formElement) return;
      function listener(event: Event) {
        // when a field is touched, add it to touched state
        const name = (event.target as HTMLInputElement).name;
        setTouchedFields((prev) => ({ ...prev, [name]: true }));
      }
      formElement.addEventListener(InternalSetFieldTouchedEvent.type, listener);
      return () => {
        formElement.removeEventListener(
          InternalSetFieldTouchedEvent.type,
          listener,
        );
      };
    }, [plan.active]);

    const handleFieldChanged = useCallback(
      (isInitial = false) => {
        // initial notifications only echo the values we passed in
        if (isInitial || !formRef.current) return;
        const formData = new FormData(formRef.current) as unknown as {
          entries: () => IterableIterator<[string, string | Blob]>;
        };
        const next: CustomerDetailsValues = {
          ...EMPTY_CUSTOMER_DETAILS_VALUES,
        };
        for (const [key, value] of formData.entries()) {
          if (key in next && typeof value === "string") {
            next[key as CustomerFieldKey] = value;
          }
        }
        onChange(next);
      },
      [onChange],
    );

    if (!plan.active || plan.groups.length === 0) {
      return null;
    }

    const toFormField = (field: CustomerFieldPlanField): ChannelFormField => ({
      label: t(`customer_details.field.${field.key}.label`),
      placeholder: t(`customer_details.field.${field.key}.placeholder`),
      type: FIELD_TYPES[field.key],
      channel_property: field.key,
      initial_value: values[field.key] || undefined,
      required: field.required,
      span: field.span,
    });

    const getFieldError = (field: CustomerFieldPlanField): string | null => {
      if (!touchedFields[field.key]) {
        // not touched yet, don't show errors while the user is typing
        return null;
      }
      const err = validateCustomerField(
        field.key,
        values[field.key] ?? "",
        field.required,
      );
      if (!err) return null;
      const message: LocaleKey | typeof err =
        field.key === "given_names" &&
        "localeKey" in err &&
        err.localeKey === "validation.required"
          ? { localeKey: "customer_details.validation.given_names_required" }
          : err;
      return getLocalizedErrorMessage(t, message, toFormField(field)) ?? "";
    };

    const renderGroup = (group: CustomerFieldPlanGroup) => {
      const formFields = group.fields.map(toFormField);
      const spans = group.fields.map((f) => f.span);
      const rowCount = Math.ceil(
        spans.reduce((agg, span) => agg + span, 0) / 2,
      );

      const errors = group.fields.map(getFieldError);
      const firstError = errors.find((e) => e !== null) ?? null;

      const isOptionalGroup = group.fields.every((f) => !f.required);
      const label = t(`customer_details.group.${group.groupKey}.label`);

      return (
        <div className="xendit-channel-form-field-group" key={group.groupKey}>
          <div className="xendit-channel-form-field-group-label-container">
            <label
              htmlFor={formFieldId(formFields[0])}
              className="xendit-text-14"
            >
              {isOptionalGroup
                ? `${label} ${t("customer_details.optional_suffix")}`
                : label}
            </label>
          </div>
          <div
            className={`xendit-form-field-group ${firstError !== null ? "invalid" : ""}`}
          >
            {formFields.map((formField, index) => {
              const position = calculateFieldPosition(spans, rowCount, index);
              const className = getFieldClassNames(
                spans,
                rowCount,
                formField,
                index,
                position,
              );
              return (
                <Field
                  key={group.fields[index].key}
                  className={className}
                  field={formField}
                  onChange={(isInitial) => {
                    if (group.fields[index].key === "country" && !isInitial) {
                      // the country dropdown doesn't fire a touched event itself
                      setTouchedFields((prev) => ({ ...prev, country: true }));
                    }
                    handleFieldChanged(isInitial);
                  }}
                  invalid={errors[index] !== null}
                  allowedCountryCodes={
                    group.fields[index].key === "country"
                      ? getIsoCountryCodes()
                      : undefined
                  }
                />
              );
            })}
          </div>
          {firstError !== null ? (
            <span className="xendit-error-message xendit-text-12">
              {firstError}
            </span>
          ) : null}
        </div>
      );
    };

    return (
      <div className="xendit-channel-form">
        <form ref={formRef}>{plan.groups.map(renderGroup)}</form>
      </div>
    );
  },
);
