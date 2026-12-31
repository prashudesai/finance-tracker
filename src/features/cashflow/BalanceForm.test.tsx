import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { closeMonth } from '../../domain/analytics/houseExpense';
import { emptyTrackerData, type RecordWrite, type TrackerData } from '../../data/repository';
import type { MonthlyBalance } from '../../schema/records';
import { useTracker } from '../../store/tracker';
import { BalanceForm } from './BalanceForm';

const MONTH_END = '2026-12-31';

const december = (monthlyBalances: MonthlyBalance[]): TrackerData => ({
  ...emptyTrackerData(),
  income: [{ id: 'i', date: '2026-12-01', member: 'A', source: 'Salary', amount: 1_00_000 }],
  expenses: [
    {
      id: 'e',
      date: '2026-12-05',
      category: 'Rent',
      subcategory: '',
      amount: 30_000,
      isAnnual: false,
    },
  ],
  monthlyBalances,
});

const opened = december([{ month: '2026-12', startBalance: 50_000 }]);
const commit = vi.fn<(writes: RecordWrite[]) => void>();
const confirm = vi.spyOn(window, 'confirm');

beforeEach(() => {
  commit.mockClear();
  confirm.mockReset().mockReturnValue(true);
});
afterEach(() => vi.clearAllMocks());

function show(data: TrackerData, today = MONTH_END) {
  useTracker.setState({ data, commit, canEdit: true });
  render(<BalanceForm month="2026-12" onDone={vi.fn()} today={today} />);
}
const type = (label: RegExp, amount: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value: amount } });
/** The working, as "label amount" lines. */
const working = () =>
  [...screen.getByLabelText('How it adds up').children].map((row) =>
    [...row.children].map((cell) => cell.textContent).join(' '),
  );

test('what is left at month end counts the opening balance, and leaves it as it was', () => {
  show(opened);
  expect(screen.getByRole('radio', { name: /Month end/ }).ariaChecked).toBe('true');
  type(/at the end of December 2026/, '110000');
  expect(working()).toEqual([
    'Opening balance ₹50,000',
    'Money in, less money out ₹70,000',
    'Should be left ₹1,20,000',
    'Unrecorded spending ₹10,000',
  ]);
  fireEvent.click(screen.getByRole('button', { name: 'Save closing balance' }));
  const row = { month: '2027-01', startBalance: 1_10_000 };
  expect(commit).toHaveBeenCalledExactlyOnceWith([
    { type: 'set', collection: 'monthlyBalances', id: '2027-01', value: row },
  ]);
  expect(confirm).not.toHaveBeenCalled();
  // The same figure as the month's review, once it's saved.
  const saved = { ...opened, monthlyBalances: [...opened.monthlyBalances, row] };
  expect(closeMonth(saved, '2026-12').unrecorded).toBe(10_000);
});

test('more left than expected says so, rather than showing negative spending', () => {
  show(opened);
  type(/at the end of/, '125000');
  expect(working().at(-1)).toBe('More than expected ₹5,000');
  expect(screen.getByText(/income that isn't recorded/)).toBeDefined();
});

test('the start of the month can still be corrected, naming both amounts first', () => {
  show(opened);
  fireEvent.click(screen.getByRole('radio', { name: /Month start/ }));
  expect(screen.queryByLabelText('How it adds up')).toBeNull();
  type(/at the start of December 2026/, '60000');
  confirm.mockReturnValue(false);
  fireEvent.click(screen.getByRole('button', { name: 'Save opening balance' }));
  expect(confirm).toHaveBeenCalledWith(
    "December 2026's opening balance is ₹50,000. Change it to ₹60,000?",
  );
  expect(commit).not.toHaveBeenCalled();
  confirm.mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Save opening balance' }));
  expect(commit).toHaveBeenCalledExactlyOnceWith([
    {
      type: 'set',
      collection: 'monthlyBalances',
      id: '2026-12',
      value: { month: '2026-12', startBalance: 60_000 },
    },
  ]);
});

test('before the last day only the start can be entered, and it says when the end can', () => {
  show(opened, '2026-12-30');
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.getByLabelText(/at the start of December 2026/)).toBeDefined();
  expect(screen.getByText(/what's left at month end from 31 Dec/)).toBeDefined();
  // An earlier month is over, so its end can be.
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2026-11' } });
  fireEvent.click(screen.getByRole('radio', { name: /Month end/ }));
  // November's end is December's start, already in.
  expect(screen.getByLabelText<HTMLInputElement>(/at the end of November 2026/).value).toBe(
    '50,000',
  );
  expect(screen.getByText(/Add November 2026's opening balance too/)).toBeDefined();
});

test('with no opening balance yet, that is asked for first', () => {
  show(december([]));
  expect(screen.getByRole('radio', { name: /Month start/ }).ariaChecked).toBe('true');
  expect(screen.getByRole('button', { name: 'Save opening balance' })).toBeDefined();
});

test('saving a balance that has not changed asks nothing and writes nothing', () => {
  show(
    december([
      { month: '2026-12', startBalance: 50_000 },
      { month: '2027-01', startBalance: 1 },
    ]),
  );
  fireEvent.click(screen.getByRole('button', { name: 'Save closing balance' }));
  expect(confirm).not.toHaveBeenCalled();
  expect(commit).not.toHaveBeenCalled();
});

test('money taken out of investments is named, as the balance should have it', () => {
  const withdrawals = [{ id: 'w', holdingId: 'h', date: '2026-12-20', amount: 25_000 }];
  const holdings = [{ id: 'h', date: '2026-06-01' }] as TrackerData['holdings'];
  show({ ...opened, holdings, withdrawals });
  expect(working()).toContain('Should be left ₹1,45,000');
  expect(screen.getByText(/counts ₹25,000 you took out of investments, so/)).toBeDefined();
});
