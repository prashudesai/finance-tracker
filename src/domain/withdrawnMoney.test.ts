import { expect, test } from 'vitest';
import { emptyTrackerData, type TrackerData } from '../data/repository';
import type { Holding, Withdrawal } from '../schema/holdings';
import { closeMonth } from './analytics/houseExpense';
import { leftOutOfBank, monthsToRaise, raisedBalances } from './withdrawnMoney';

const bond = {
  id: 'bond',
  kind: 'investment',
  type: 'Bonds',
  name: 'Bond',
  member: 'A',
  date: '2025-06-01',
  openingInvested: 5_00_000,
  openingValue: 5_00_000,
  monthly: 0,
  autoContribute: false,
} as Holding;
const MONTHS = ['2026-09', '2026-10', '2026-11', '2026-12'];

/**
 * ₹1,00,000 a month comes in, from ₹50,000 in the bank at the start of September. Each month
 * leaves `gaps` unrecorded, and December's end balance is as given.
 */
function year(gap: number, decemberEnd: number): TrackerData {
  return {
    ...emptyTrackerData(),
    income: MONTHS.map((month) => ({
      id: month,
      date: `${month}-01`,
      member: 'A',
      source: 'Salary',
      amount: 1_00_000,
    })),
    holdings: [bond],
    monthlyBalances: [
      ...MONTHS.map((month, index) => ({
        month,
        startBalance: 50_000 + index * (1_00_000 - gap),
      })),
      { month: '2027-01', startBalance: decemberEnd },
    ],
  };
}
const out = (date: string, amount = 25_000, id = 'w'): Withdrawal => ({
  id,
  holdingId: 'bond',
  date,
  amount,
});

test('it goes into a balance typed in without it, and not into one that has it', () => {
  // December should end at ₹4,50,000 before the withdrawal.
  expect(monthsToRaise(year(0, 4_50_000), out('2026-12-31'))).toEqual(['2027-01']);
  expect(monthsToRaise(year(0, 4_75_000), out('2026-12-31'))).toEqual([]);
  // ₹5,000 of it was spent and never recorded.
  expect(monthsToRaise(year(0, 4_70_000), out('2026-12-31'))).toEqual([]);
});

test("the household's usual unrecorded spending doesn't hide it, or stand in for it", () => {
  // ₹30,000 goes unrecorded every month, more than was taken out.
  const start = 50_000 + 3 * 70_000;
  expect(monthsToRaise(year(30_000, start + 70_000 + 25_000), out('2026-12-10'))).toEqual([]);
  expect(monthsToRaise(year(30_000, start + 70_000), out('2026-12-10'))).toEqual(['2027-01']);
});

test('every later balance is raised, past a month with none typed in', () => {
  const data = year(0, 4_50_000);
  const gaps = { ...data, monthlyBalances: data.monthlyBalances.filter((_, i) => i !== 2) };
  expect(monthsToRaise(gaps, out('2026-10-20'))).toEqual(['2026-12', '2027-01']);
});

test('nothing is raised with no later balance, or before balances or records began', () => {
  const data = year(0, 4_50_000);
  expect(monthsToRaise(data, out('2027-01-01'))).toEqual([]);
  // Far more than the first balance held, so only the dates can rule these out.
  const salary = { id: 'may', date: '2026-05-01', member: 'A', source: 'Salary', amount: 1_00_000 };
  const longer = { ...data, income: [salary, ...data.income] };
  expect(monthsToRaise(longer, out('2026-08-15', 5_00_000))).toEqual([]);
  const early = [{ month: '2026-01', startBalance: 1 }, ...data.monthlyBalances];
  expect(monthsToRaise({ ...data, monthlyBalances: early }, out('2026-02-15', 5_00_000))).toEqual(
    [],
  );
});

test('withdrawals already saved are found, one by one, until each is settled', () => {
  const both = [out('2026-12-10', 25_000, 'a'), out('2026-12-20', 40_000, 'b')];
  let data: TrackerData = { ...year(0, 4_50_000), withdrawals: both };
  // Taken for spending until they're added.
  expect(closeMonth(data, '2026-12').unrecorded).toBe(65_000);
  const found = () => leftOutOfBank(data, '2027-01-02').map((row) => row.withdrawal.id);
  expect(found()).toEqual(['b', 'a']);

  const raise = (id: string, months: string[]) => {
    const amount = both.find((row) => row.id === id)?.amount ?? 0;
    data = {
      ...data,
      withdrawals: data.withdrawals.map((row) =>
        row.id === id ? { ...row, raised: months } : row,
      ),
      monthlyBalances: raisedBalances(data.monthlyBalances, months, amount),
    };
  };
  raise('b', ['2027-01']);
  expect(found()).toEqual(['a']);
  raise('a', ['2027-01']);
  expect(found()).toEqual([]);
  expect(closeMonth(data, '2026-12').unrecorded).toBe(0);
  expect(data.monthlyBalances.at(-1)?.startBalance).toBe(5_15_000);
});

test('one said to be spent, an old one, or one of a deleted investment is left alone', () => {
  const data = year(0, 4_50_000);
  const found = (row: Withdrawal, today = '2027-01-02', holdings = data.holdings) =>
    leftOutOfBank({ ...data, holdings, withdrawals: [row] }, today).length;
  expect(found(out('2026-12-10'))).toBe(1);
  // The balance typed in has it already.
  const has = { ...year(0, 4_75_000), withdrawals: [out('2026-12-10')] };
  expect(leftOutOfBank(has, '2027-01-02')).toEqual([]);
  expect(found({ ...out('2026-12-10'), raised: [] })).toBe(0);
  expect(found(out('2026-12-10'), '2027-04-01')).toBe(0);
  expect(found(out('2026-12-10'), '2027-01-02', [])).toBe(0);
});
