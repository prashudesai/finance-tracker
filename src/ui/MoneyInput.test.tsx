import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { cleanAmount, groupAmount } from './amountText';
import { MoneyInput } from './MoneyInput';

test('amounts are grouped the Indian way', () => {
  const cases = [
    ['', ''],
    ['0', '0'],
    ['999', '999'],
    ['1000', '1,000'],
    ['99999', '99,999'],
    ['100000', '1,00,000'],
    ['2080000', '20,80,000'],
    ['123456789', '12,34,56,789'],
    ['1234.5', '1,234.5'],
    ['1234.', '1,234.'],
    ['.5', '.5'],
    ['-250000', '-2,50,000'],
  ];
  for (const [plain = '', shown] of cases) {
    expect(groupAmount(plain)).toBe(shown);
    expect(cleanAmount(groupAmount(plain))).toBe(plain);
  }
});

test('typed or pasted text becomes plain digits', () => {
  expect(cleanAmount('₹ 1,25,000.50')).toBe('125000.50');
  expect(cleanAmount('12.345')).toBe('12.34');
  expect(cleanAmount('1.2.3')).toBe('1.23');
  expect(cleanAmount('12abc')).toBe('12');
});

function Box({ start }: { start: string }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <MoneyInput aria-label="Amount" onValue={setValue} value={value} />
      <output>{value}</output>
    </>
  );
}

/** What a browser does for one key: change the text, move the cursor, then report it. */
const edit = (input: HTMLInputElement, text: string, cursor: number) => {
  input.focus();
  fireEvent.change(input, {
    target: { value: text, selectionStart: cursor, selectionEnd: cursor },
  });
};

test('the cursor stays beside the digit being typed when commas move', () => {
  render(<Box start="12345" />);
  const input = screen.getByLabelText('Amount') as HTMLInputElement;
  expect(input.value).toBe('12,345');
  // A 9 typed after the 1: "1|2,345" becomes "19|2,345", shown as 1,92,345.
  edit(input, '192,345', 2);
  expect(input.value).toBe('1,92,345');
  expect(input.selectionStart).toBe(3);
  expect(screen.getByRole('status').textContent).toBe('192345');
});

test('a letter is dropped without moving the cursor', () => {
  render(<Box start="12345" />);
  const input = screen.getByLabelText('Amount') as HTMLInputElement;
  edit(input, '12x,345', 3);
  expect(input.value).toBe('12,345');
  expect(input.selectionStart).toBe(2);
});

test('Delete before a comma steps over it, so the next digit goes', () => {
  render(<Box start="12345" />);
  const input = screen.getByLabelText('Amount') as HTMLInputElement;
  input.focus();
  input.setSelectionRange(2, 2);
  fireEvent.keyDown(input, { key: 'Delete' });
  expect(input.selectionStart).toBe(3);
});
