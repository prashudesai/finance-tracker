import {
  forwardRef,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type ForwardedRef,
} from 'react';
import { cleanAmount, groupAmount } from './amountText';

export type MoneyInputProps = Omit<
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
  MoneyInputProps & { value: string; onValue: (value: string) => void }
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
