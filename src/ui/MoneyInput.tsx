import {
  forwardRef,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ForwardedRef,
} from 'react';
import { useController, type Control, type FieldPath, type FieldValues } from 'react-hook-form';
import { cleanAmount, groupAmount } from './amountText';

type InputProps = Omit<
  ComponentPropsWithoutRef<'input'>,
  'value' | 'defaultValue' | 'onChange' | 'type' | 'inputMode'
>;

function assign(ref: ForwardedRef<HTMLInputElement>, node: HTMLInputElement | null) {
  if (typeof ref === 'function') ref(node);
  else if (ref) ref.current = node;
}

/**
 * An amount in rupees, with commas as it's typed: 20,80,000. It takes and reports plain
 * digits, so `Number(value)` works on what it gives back.
 */
export const MoneyInput = forwardRef<
  HTMLInputElement,
  InputProps & { value: string; onValue: (value: string) => void }
>(function MoneyInput({ value, onValue, onKeyDown, ...props }, ref) {
  const element = useRef<HTMLInputElement | null>(null);
  // How many characters other than commas sit before the cursor, to put it back afterwards.
  const before = useRef<number | null>(null);
  const [, redraw] = useState(0);

  useLayoutEffect(() => {
    const node = element.current;
    if (!node || before.current === null) return;
    let position = 0;
    for (let left = before.current; left > 0 && position < node.value.length; position++) {
      if (node.value[position] !== ',') left--;
    }
    before.current = null;
    if (document.activeElement === node) node.setSelectionRange(position, position);
  });

  return (
    <input
      autoComplete="off"
      {...props}
      inputMode="decimal"
      onChange={(event) => {
        const { value: typed, selectionStart } = event.target;
        before.current = cleanAmount(typed.slice(0, selectionStart ?? typed.length)).length;
        onValue(cleanAmount(typed));
        // Typing something it drops leaves the value as it was, but the cursor still moved.
        redraw((count) => count + 1);
      }}
      onKeyDown={(event) => {
        // Delete just before a comma removes the digit after it, not the comma.
        const { selectionStart, selectionEnd, value: shown } = event.currentTarget;
        if (
          event.key === 'Delete' &&
          selectionStart !== null &&
          selectionStart === selectionEnd &&
          shown[selectionStart] === ','
        ) {
          event.currentTarget.setSelectionRange(selectionStart + 1, selectionStart + 1);
        }
        onKeyDown?.(event);
      }}
      ref={(node) => {
        element.current = node;
        assign(ref, node);
      }}
      type="text"
      value={groupAmount(value)}
    />
  );
});

const asText = (value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) ? String(value) : '';

/** `MoneyInput` as a field of a react-hook-form form. The form holds a number, or NaN if empty. */
export function MoneyFormInput<Values extends FieldValues, Output = Values>({
  control,
  name,
  onEdit,
  optional = false,
  ...props
}: InputProps & {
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
