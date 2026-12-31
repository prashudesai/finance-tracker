import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { emptyTrackerData, type RecordWrite, type TrackerData } from '../../data/repository';
import type { Loan } from '../../schema/records';
import { useTracker } from '../../store/tracker';
import { localDate } from '../../ui/format';
import { nextMonth, previousMonth } from '../../domain/calendar';
import { LoanForm } from './LoanForm';
import { LoanHistory } from './LoanHistory';

HTMLDialogElement.prototype.showModal = function showModal() {
  this.open = true;
};

const NOW = localDate().slice(0, 7);
const LAST = previousMonth(NOW);
/** ₹50,000 at the start of last month, ₹1,00,000 a month of income, and this month as typed. */
const household = (thisMonth: number | null, loans: Loan[] = []): TrackerData => ({
  ...emptyTrackerData(),
  income: [
    { id: 'i', date: `${LAST}-01`, member: 'A', source: 'Salary', amount: 1_00_000 },
    { id: 'j', date: `${NOW}-01`, member: 'A', source: 'Salary', amount: 1_00_000 },
  ],
  loans,
  monthlyBalances: [
    { month: LAST, startBalance: 50_000 },
    ...(thisMonth === null ? [] : [{ month: NOW, startBalance: thisMonth }]),
  ],
});
const gold: Loan = {
  id: 'gold',
  type: 'Gold Loan',
  member: '',
  date: `${LAST}-10`,
  principal: 2_00_000,
  openingRate: 9,
  openingEmi: 0,
  dailyInterestBasis: false,
  firstEmiInterestMethod: 'monthly',
  changes: [],
};
const commit = vi.fn<(writes: RecordWrite[]) => void>();
const open = (data: TrackerData, initial?: Loan) => {
  useTracker.setState({ data, commit });
  render(<LoanForm {...(initial ? { initial } : {})} onDone={() => undefined} />);
};
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const chosen = (name: string) =>
  screen.getByRole('radio', { name }).getAttribute('aria-checked') === 'true';
const saved = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Save loan' }));
  await waitFor(() => expect(commit).toHaveBeenCalledOnce());
  const writes = commit.mock.calls[0]?.[0] ?? [];
  return {
    loan: writes.find((row) => row.collection === 'loans') as { value: Loan },
    balances: writes
      .filter((row) => row.collection === 'monthlyBalances')
      .map((row) => (row.type === 'set' ? row.value : null)),
  };
};
const fill = (date: string) => {
  type('Debt Type', 'Gold Loan');
  type('Principal Amount (₹)', '200000');
  type('Interest Rate (% p.a.)', '9');
  type('EMI (₹)', '0');
  type('Start Date', date);
};

beforeEach(() => commit.mockClear());

test('a gold loan goes to the bank by itself, and a home loan does not', async () => {
  open(household(1_50_000));
  // The form opens on a home loan.
  expect(chosen('To a seller or builder')).toBe(true);
  fill(`${NOW}-01`);
  expect(chosen('Into our bank')).toBe(true);
  expect(screen.getByRole('status').textContent).toBe(
    'In the bank: ₹2,50,000 → ₹4,50,000, ready to spend or invest.',
  );
  const { loan, balances } = await saved();
  expect(loan.value).toMatchObject({ type: 'Gold Loan', toBank: true });
  expect(loan.value).not.toHaveProperty('raised');
  expect(balances).toEqual([]);
});

test('one sent to a seller is saved as that, and leaves the bank alone', async () => {
  open(household(1_50_000));
  fill(`${NOW}-01`);
  fireEvent.click(screen.getByRole('radio', { name: 'To a seller or builder' }));
  expect(screen.queryByRole('status')).toBeNull();
  expect((await saved()).loan.value.toBank).toBe(false);
});

test('one from last month raises the balance typed in since, unless that has it', async () => {
  open(household(1_50_000));
  fill(`${LAST}-10`);
  expect(chosen('No, add it to the bank')).toBe(true);
  expect(screen.getByRole('status').textContent).toContain('₹2,50,000 → ₹4,50,000');
  const first = await saved();
  expect(first.loan.value.raised).toEqual([NOW]);
  expect(first.balances).toEqual([{ month: NOW, startBalance: 3_50_000 }]);

  cleanup();
  commit.mockClear();
  open(household(3_50_000));
  fill(`${LAST}-10`);
  expect(chosen('Yes, it’s already in it')).toBe(true);
  const second = await saved();
  expect(second.loan.value).toMatchObject({ toBank: true, raised: [] });
  expect(second.balances).toEqual([]);
});

test('a loan from before the bank balances says they count it, and asks nothing', () => {
  open(household(1_50_000));
  fill('2020-01-10');
  expect(screen.getByRole('status').textContent).toMatch(/from before your bank balances begin/);
  expect(screen.queryByRole('radio', { name: 'No, add it to the bank' })).toBeNull();
});

test('editing a loan moves what it raised, and only when its money changes', async () => {
  const loan: Loan = { ...gold, toBank: true, raised: [NOW] };
  open(household(3_50_000, [loan]), loan);
  type('Interest Rate (% p.a.)', '10');
  const rate = await saved();
  expect(rate.loan.value).toMatchObject({ openingRate: 10, toBank: true, raised: [NOW] });
  expect(rate.balances).toEqual([]);

  cleanup();
  commit.mockClear();
  open(household(3_50_000, [loan]), loan);
  type('Principal Amount (₹)', '250000');
  const more = await saved();
  expect(more.loan.value.raised).toEqual([NOW]);
  expect(more.balances).toEqual([{ month: NOW, startBalance: 4_00_000 }]);

  cleanup();
  commit.mockClear();
  open(household(3_50_000, [loan]), loan);
  fireEvent.click(screen.getByRole('radio', { name: 'To a seller or builder' }));
  const gone = await saved();
  expect(gone.loan.value.toBank).toBe(false);
  expect(gone.loan.value).not.toHaveProperty('raised');
  expect(gone.balances).toEqual([{ month: NOW, startBalance: 1_50_000 }]);
});

test('changing the rate of a loan said to be spent does not add it to the bank', async () => {
  const loan: Loan = { ...gold, toBank: true, raised: [] };
  open(household(1_50_000, [loan]), loan);
  type('Interest Rate (% p.a.)', '10');
  const { loan: write, balances } = await saved();
  expect(write.value.raised).toEqual([]);
  expect(balances).toEqual([]);
});

test('editing a loan nobody was asked about leaves it unanswered', async () => {
  open(household(1_50_000, [gold]), gold);
  expect(chosen('Into our bank')).toBe(false);
  expect(chosen('To a seller or builder')).toBe(false);
  type('Interest Rate (% p.a.)', '10');
  const { loan, balances } = await saved();
  expect(loan.value).not.toHaveProperty('toBank');
  expect(balances).toEqual([]);
});

test('a top-up goes to the bank, and deleting it takes it back', () => {
  const home: Loan = { ...gold, type: 'Home Loan', openingEmi: 5_000, toBank: false };
  useTracker.setState({ data: household(1_50_000, [home]), commit, canEdit: true });
  const { unmount } = render(<LoanHistory loan={home} onClose={() => undefined} start="topup" />);
  type('Date', `${LAST}-20`);
  type('Amount (₹)', '50000');
  expect(screen.getByRole('status').textContent).toContain('₹2,50,000 → ₹3,00,000');
  fireEvent.click(screen.getByRole('button', { name: 'Save top-up' }));
  const [loanWrite, ...rest] = commit.mock.calls[0]?.[0] ?? [];
  const next = (loanWrite as { value: Loan }).value;
  expect(next.changes[0]).toMatchObject({ amount: 50_000, toBank: true, raised: [NOW] });
  expect(rest.map((row) => (row.type === 'set' ? row.value : null))).toEqual([
    { month: NOW, startBalance: 2_00_000 },
  ]);

  unmount();
  commit.mockClear();
  expect(nextMonth(LAST)).toBe(NOW);
  useTracker.setState({ data: household(2_00_000, [next]) });
  render(<LoanHistory loan={next} onClose={() => undefined} />);
  fireEvent.click(screen.getByRole('button', { name: `Delete change of ${LAST}-20` }));
  expect(commit.mock.calls[0]?.[0][1]).toMatchObject({
    collection: 'monthlyBalances',
    value: { month: NOW, startBalance: 1_50_000 },
  });
});
