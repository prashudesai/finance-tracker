import { emptyTrackerData, type TrackerData } from '../data/repository';
import type { Holding } from '../schema/holdings';
import type { Loan } from '../schema/records';
import { closeMonth } from './analytics/houseExpense';
import { bankGap } from './bankGap';

const income = (month: string, amount = 1_00_000) => ({
  id: `i${month}`,
  date: `${month}-01`,
  member: 'A',
  source: 'Salary',
  amount,
});
/** Three months, each opening balance chosen to leave the given gap in the month before. */
const household = (gaps: [number, number, number], extra: Partial<TrackerData> = {}) => {
  const months = ['2026-08', '2026-09', '2026-10', '2026-11'];
  let balance = 1_00_000;
  const monthlyBalances = months.map((month, index) => {
    const row = { month, startBalance: balance };
    balance += 1_00_000 - (gaps[index] ?? 0);
    return row;
  });
  return {
    ...emptyTrackerData(),
    income: months.slice(0, 3).map((month) => income(month)),
    monthlyBalances,
    ...extra,
  } as TrackerData;
};
const holding = (overrides: Partial<Holding>): Holding =>
  ({
    id: 'fd',
    kind: 'investment',
    type: 'Fixed Deposits',
    name: 'Bank FD',
    member: 'A',
    date: '2026-10-12',
    openingInvested: 60_000,
    openingValue: 60_000,
    monthly: 0,
    autoContribute: false,
    ...overrides,
  }) as Holding;
const loan: Loan = {
  id: 'l',
  type: 'Personal Loan',
  member: 'A',
  date: '2026-10-10',
  principal: 40_000,
  openingRate: 12,
  openingEmi: 5_000,
  changes: [],
};

test('asks only when a gap is well above what is usual', () => {
  expect(bankGap(household([20_000, 22_000, 24_000]), '2026-10')).toBeNull();
  expect(bankGap(household([20_000, 22_000, 80_000]), '2026-10')).toMatchObject({
    direction: 'missing',
    amount: 80_000,
    usual: 21_000,
  });
  // Small amounts are everyday spending, even when nothing was missing before.
  expect(bankGap(household([0, 0, 4_000]), '2026-10')).toBeNull();
});

test('with too few earlier months, a quarter of income is the line', () => {
  expect(bankGap(household([24_000, 0, 0]), '2026-08')).toBeNull();
  expect(bankGap(household([26_000, 0, 0]), '2026-08')).toMatchObject({ usual: null });
});

test('an investment not marked as paid from the bank is offered, and marking it settles it', () => {
  const data = household([5_000, 5_000, 65_000], {
    holdings: [
      holding({}),
      holding({ id: 'big', openingInvested: 9_00_000 }),
      holding({ id: 'old', date: '2026-09-12' }),
      holding({ id: 'pf', kind: 'pf' }),
    ],
  });
  expect(bankGap(data, '2026-10')?.holdings.map((row) => row.id)).toEqual(['fd']);
  const settled = {
    ...data,
    holdings: data.holdings.map((row) => (row.id === 'fd' ? { ...row, fromBank: true } : row)),
  };
  expect(closeMonth(settled, '2026-10').unrecorded).toBe(5_000);
  expect(bankGap(settled, '2026-10')).toBeNull();
});

test('more in the bank than expected offers a loan not marked as paid in', () => {
  const data = household([5_000, 5_000, -40_000], { loans: [loan] });
  expect(bankGap(data, '2026-10')).toMatchObject({ direction: 'extra', amount: 40_000 });
  expect(bankGap(data, '2026-10')?.loans.map((row) => row.id)).toEqual(['l']);
  expect(bankGap({ ...data, loans: [{ ...loan, toBank: true }] }, '2026-10')).toBeNull();
  // Already counted, it isn't offered again when something else is behind the rest.
  const more = household([5_000, 5_000, -90_000], { loans: [{ ...loan, toBank: true }] });
  expect(bankGap(more, '2026-10')).toMatchObject({ amount: 50_000, loans: [] });
});

test('a month without its closing balance has nothing to ask', () => {
  expect(bankGap(household([0, 0, 0]), '2026-11')).toBeNull();
});
