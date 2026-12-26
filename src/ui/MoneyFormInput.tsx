import { useState } from 'react';
import { useController, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { MoneyInput, type MoneyInputProps } from './MoneyInput';

// Apart from `MoneyInput`, so Home's one amount box doesn't bring react-hook-form with it.

const asText = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? String(value) : '';

/** `MoneyInput` as a field of a react-hook-form form. The form holds a number, or NaN if empty. */
export function MoneyFormInput<Values extends FieldValues, Output = Values>({
  control,
  name,
  onEdit,
  optional = false,
  ...props
}: MoneyInputProps & {
  control: Control<Values, unknown, Output>;
  name: FieldPath<Values>;
  /** Called when someone types, but not when the form fills the amount in itself. */
  onEdit?: () => void;
  /** Left empty, the field has no value, rather than one that isn't a number. */
  optional?: boolean;
}) {
  const { field } = useController({ control, name });
  // Keeps what's typed, such as "12.", which the number alone would lose.
  const [text, setText] = useState(asText(field.value));
  const parse = (typed: string) => (typed === '' ? Number.NaN : Number(typed));
  const shown = asText(field.value) === asText(parse(text)) ? text : asText(field.value);

  return (
    <MoneyInput
      {...props}
      name={field.name}
      onBlur={field.onBlur}
      onValue={(typed) => {
        setText(typed);
        onEdit?.();
        field.onChange(typed === '' && optional ? undefined : parse(typed));
      }}
      ref={field.ref}
      value={shown}
    />
  );
}
