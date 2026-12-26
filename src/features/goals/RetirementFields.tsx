import { Field } from '../../ui/Field';
import { MoneyInput } from '../../ui/MoneyInput';

/** A number field that keeps what's typed, even mid-edit, and reports a number. */
export function NumberField({
  label,
  value,
  onChange,
  step = 1,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  step?: number;
}) {
  return (
    <Field label={label}>
      <input
        inputMode="decimal"
        onChange={(event) => onChange(event.target.value)}
        step={step}
        type="number"
        value={value}
      />
    </Field>
  );
}

/** The same for an amount in rupees, with commas as it's typed. */
export function MoneyField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      <MoneyInput onValue={onChange} value={value} />
    </Field>
  );
}
