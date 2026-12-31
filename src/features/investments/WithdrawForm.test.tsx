import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { emptyTrackerData, type RecordWrite, type TrackerData } from '../../data/repository';
import { bankBalances, netWorth } from '../../domain/analytics/netWorth';
import { closeMonth } from '../../domain/analytics/houseExpense';
import { withdrawalSchema, type Holding } from '../../schema/holdings';
import type { MonthlyBalance } from '../../schema/records';
import { useTracker } from '../../store/tracker';
import { HoldingHistory } from './HoldingHistory';
import { MaturityActions } from './MaturityActions';
import { WithdrawForm } from './WithdrawForm';

const bond = {
  id: 'bond',
  kind: 'investment',
  type: 'Bonds',
  name: 'Bond',
  member: 'A',
  date: '2026-06-01',
  openingInvested: 2_00_000,
  openingValue: 2_00_000,
  monthly: 0,
  autoContribute: false,
} as Holding;

/** December closed with ₹1,40,000 in the bank, ₹10,000 short of what the records explain. */
const closed: TrackerData = {
  ...emptyTrackerData(),
  income: [{ id: 'i', date: '2026-12-01', member: 'A', source: 'Salary', amount: 1_00_000 }],
  holdings: [bond],
  monthlyBalances: [
    { month: '2026-12', startBalance: 50_000 },
    { month: '2027-01', startBalance: 1_40_000 },
  ],
};
const TODAY = '2027-01-01';

/** Applies the writes, as the store does. */
function apply(data: TrackerData, writes: RecordWrite[]): TrackerData {
  const next = structuredClone(data) as unknown as Record<string, Record<string, unknown>[]>;
  for (const write of writes) {
    const key = write.collection === 'monthlyBalances' ? 'month' : 'id';
    const rows = (next[write.collection] ?? []).filter((row) => row[key] !== write.id);
    if (write.type === 'set') rows.push(write.value as Record<string, unknown>);
    next[write.collection] = rows;
  }
  return next as unknown as TrackerData;
}

beforeEach(() => {
  vi.setSystemTime(new Date(`${TODAY}T12:00:00`));
  useTracker.setState({
    data: closed,
    canEdit: true,
    commit: (writes) => useTracker.setState((state) => ({ data: apply(state.data, writes) })),
  });
  return () => vi.useRealTimers();
});

const now = () => useTracker.getState().data;
const figures = () => ({
  bank: bankBalances(now())('2027-01'),
  netWorth: netWorth(now(), TODAY).netWorth,
  unrecorded: closeMonth(now(), '2026-12').unrecorded,
});
const save = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Save withdrawal' });

function withdraw(date: string) {
  const view = render(<WithdrawForm holding={bond} onDone={vi.fn()} />);
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: date } });
  fireEvent.change(screen.getByLabelText(/Amount withdrawn/), { target: { value: '25000' } });
  return view;
}

test('money taken out this month goes to the bank with nothing to answer', () => {
  withdraw(TODAY);
  expect(screen.queryByRole('radio')).toBeNull();
  expect(screen.getByRole('status').textContent).toBe(
    'In the bank: ₹1,40,000 → ₹1,65,000, ready to spend or invest.',
  );
  fireEvent.click(save());
  expect(figures()).toEqual({ bank: 1_65_000, netWorth: 3_40_000, unrecorded: 10_000 });
});

test('a balance typed in without it is raised, and lowered again if it is deleted', () => {
  const before = figures();
  const { unmount } = withdraw('2026-12-31');
  expect(
    screen.getByText(/already in the ₹1,40,000 you had in the bank at the end of December 2026/),
  ).toBeDefined();
  // It's added without having to be asked.
  expect(screen.getByRole('radio', { name: 'No, add it to the bank' }).ariaChecked).toBe('true');
  expect(screen.getByRole('status').textContent).toContain('₹1,40,000 → ₹1,65,000');
  fireEvent.click(save());
  // It moves from the investment to the bank, and isn't taken for spending.
  expect(figures()).toEqual({ ...before, bank: 1_65_000 });
  const [saved] = now().withdrawals;
  expect(withdrawalSchema.parse(saved).raised).toEqual(['2027-01']);

  unmount();
  render(<HoldingHistory holding={bond} />);
  fireEvent.change(screen.getByLabelText('History type'), { target: { value: 'withdrawals' } });
  fireEvent.click(screen.getByRole('button', { name: /^Remove withdrawal/ }));
  expect(now().withdrawals).toEqual([]);
  expect(figures()).toEqual(before);
});

test('a balance that already has it stays as typed, whether worked out or chosen', () => {
  const { unmount } = withdraw('2026-12-31');
  fireEvent.click(screen.getByRole('radio', { name: /already in it/ }));
  expect(screen.getByRole('status').textContent).toBe('Your bank balance stays at ₹1,40,000.');
  fireEvent.click(save());
  expect(now().monthlyBalances).toEqual(closed.monthlyBalances);
  // Settled, so Money doesn't ask about it.
  expect(now().withdrawals[0]?.raised).toEqual([]);

  unmount();
  // ₹25,000 more than the records explain: the balance was read after the money came in.
  const [opening] = closed.monthlyBalances;
  if (!opening) throw new Error('No opening balance');
  const read = [opening, { month: '2027-01', startBalance: 1_75_000 }];
  useTracker.setState({ data: { ...closed, monthlyBalances: read } });
  withdraw('2026-12-31');
  expect(screen.getByRole('radio', { name: /already in it/ }).ariaChecked).toBe('true');
  fireEvent.click(save());
  expect(now().monthlyBalances).toEqual(read);
  expect(closeMonth(now(), '2026-12').unrecorded).toBe(0);
});

test('with no bank balance typed in, it says where to add one', () => {
  useTracker.setState({ data: { ...closed, monthlyBalances: [] } });
  withdraw(TODAY);
  expect(screen.getByRole('status').textContent).toMatch(/Enter your bank balance on Money/);
});

test('a deposit marked Received goes to the bank too', () => {
  render(
    <MaturityActions
      fallback={null}
      label="Bond matured"
      maturity={{ holdingId: 'bond', date: '2026-12-31', value: 2_00_000 }}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /^Principal received/ }));
  expect(figures()).toEqual({ bank: 3_40_000, netWorth: 3_40_000, unrecorded: 10_000 });
  expect(now().withdrawals[0]?.raised).toEqual(['2027-01']);
});

test('every later balance can be raised, and another date is worked out afresh', () => {
  const november: MonthlyBalance = { month: '2026-11', startBalance: 20_000 };
  useTracker.setState({
    data: { ...closed, monthlyBalances: [...closed.monthlyBalances, november] },
  });
  withdraw('2026-10-10');
  expect(screen.getByText(/and 2 earlier balances/)).toBeDefined();
  fireEvent.click(screen.getByRole('radio', { name: 'No, add it to the bank' }));
  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-11-10' } });
  expect(screen.getByText(/and 1 earlier balance\)/)).toBeDefined();
  // December opened ₹30,000 higher than November's records explain, so it has it already.
  expect(screen.getByRole('radio', { name: /already in it/ }).ariaChecked).toBe('true');
  fireEvent.click(screen.getByRole('radio', { name: 'No, add it to the bank' }));
  fireEvent.click(save());
  const balances = new Map(now().monthlyBalances.map((row) => [row.month, row.startBalance]));
  expect(Object.fromEntries(balances)).toEqual({
    '2026-11': 20_000,
    '2026-12': 75_000,
    '2027-01': 1_65_000,
  });
});
