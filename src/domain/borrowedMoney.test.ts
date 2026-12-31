import { expect, test } from 'vitest';
import { emptyTrackerData, type TrackerData } from '../data/repository';
import type { Loan } from '../schema/records';
import { borrowedToBank } from './analytics/flows';
import { closeMonth } from './analytics/houseExpense';
import {
  loanName,
  loanRaises,
  loansLeftOut,
  reachBank,
  settleLoan,
  usuallyReachesBank,
  withoutReceipt,
} from './borrowedMoney';
import { replaceBalances, shiftBalances } from './cashflow';

const gold: Loan = {
  id: 'gold',
  type: 'Gold Loan',
  member: '',
  date: '2026-12-10',
  principal: 2_00_000,
  openingRate: 9,
  openingEmi: 0,
  changes: [],
};
const topup = { id: 't', type: 'topup' as const, date: '2026-12-20', amount: 50_000 };
/** ₹1,00,000 a month from November, with December ending at what the records explain. */
const household = (loans: Loan[], decemberEnd: number | null = 2_50_000): TrackerData => ({
  ...emptyTrackerData(),
  income: ['2026-11', '2026-12'].map((month) => ({
    id: month,
    date: `${month}-01`,
    member: 'A',
    source: 'Salary',
    amount: 1_00_000,
  })),
  loans,
  monthlyBalances: [
    { month: '2026-11', startBalance: 50_000 },
    { month: '2026-12', startBalance: 1_50_000 },
    ...(decemberEnd === null ? [] : [{ month: '2027-01', startBalance: decemberEnd }]),
  ],
});
const TODAY = '2027-01-02';
const asked = (data: TrackerData, today = TODAY) => loansLeftOut(data, today).map((row) => row.id);

test('gold and personal loans reach the bank; home, vehicle and card debt do not', () => {
  for (const type of ['Gold Loan', 'Gold Loan OD', 'Personal Loan', 'Other', 'From a friend']) {
    expect(usuallyReachesBank(type), type).toBe(true);
  }
  for (const type of ['Home Loan', 'Vehicle Loan', 'Car loan', 'Education Loan', 'Credit Card']) {
    expect(usuallyReachesBank(type), type).toBe(false);
  }
  expect([loanName('Gold Loan'), loanName('Other')]).toEqual(['Gold Loan', 'Other loan']);
});

test('a loan raises a later balance that lacks it, and not one that has it', () => {
  const received = { date: gold.date, amount: gold.principal };
  expect(reachBank(household([]), received, null)).toMatchObject({
    inBank: 'no',
    raised: ['2027-01'],
  });
  expect(reachBank(household([], 4_50_000), received, null)).toMatchObject({
    inBank: 'yes',
    raised: [],
  });
  // The person's own answer wins, either way.
  expect(reachBank(household([]), received, 'yes').raised).toEqual([]);
  expect(reachBank(household([], 4_50_000), received, 'no').raised).toEqual(['2027-01']);
  // Before the bank balances begin, they already have it.
  expect(reachBank(household([]), { ...received, date: '2026-10-10' }, 'no')).toMatchObject({
    later: [],
    raised: [],
  });
});

test('a loan nobody was asked about is found, unless its kind goes to a seller', () => {
  expect(asked(household([gold]))).toEqual(['gold']);
  // With no balance typed in since, it's missing from the bank however old it is.
  expect(asked(household([gold], null), '2027-08-01')).toEqual(['gold']);
  expect(asked(household([{ ...gold, type: 'Home Loan' }]))).toEqual([]);
  expect(asked(household([{ ...gold, lifestyle: true }]))).toEqual([]);
  expect(asked(household([{ ...gold, toBank: false }]))).toEqual([]);
  expect(asked(household([{ ...gold, date: '2026-10-10' }]))).toEqual([]);
  expect(asked(household([{ ...gold, date: '2027-01-05' }]))).toEqual([]);
  // A balance typed in since that has it, or an old loan with one, needs nothing.
  expect(asked(household([gold], 4_50_000))).toEqual([]);
  expect(asked(household([gold]), '2027-08-01')).toEqual([]);
});

test('one paid in is asked about only while a later balance lacks it and it is not settled', () => {
  expect(asked(household([{ ...gold, toBank: true }]))).toEqual(['gold']);
  expect(asked(household([{ ...gold, toBank: true }], 4_50_000))).toEqual([]);
  expect(asked(household([{ ...gold, toBank: true }], null))).toEqual([]);
  expect(asked(household([{ ...gold, toBank: true, raised: [] }]))).toEqual([]);
});

test('adding it puts it in the bank and out of spending, and deleting it takes it back', () => {
  const data = household([{ ...gold, toBank: true }]);
  // Taken for spending until it's added.
  expect(closeMonth(data, '2026-12').unrecorded).toBe(2_00_000);
  const [row] = loansLeftOut(data, TODAY);
  if (!row) throw new Error('Not found');
  const loan = settleLoan(row, true);
  expect(loan).toEqual({ ...gold, toBank: true, raised: ['2027-01'] });
  const moved = shiftBalances(data.monthlyBalances, [{ months: row.months, by: row.amount }]);
  const after = {
    ...data,
    loans: [loan],
    monthlyBalances: replaceBalances(data.monthlyBalances, moved),
  };
  expect(after.monthlyBalances.at(-1)?.startBalance).toBe(4_50_000);
  expect(closeMonth(after, '2026-12').unrecorded).toBe(0);
  expect(asked(after)).toEqual([]);
  expect(shiftBalances(after.monthlyBalances, loanRaises(loan))).toEqual([
    { month: '2027-01', startBalance: 2_50_000 },
  ]);
});

test('a loan that went elsewhere, or was spent, is settled without touching the bank', () => {
  const settled = (loan: Loan) => {
    const [row] = loansLeftOut(household([loan]), TODAY);
    if (!row) throw new Error('Not found');
    return settleLoan(row, false);
  };
  expect(settled(gold)).toEqual({ ...gold, toBank: false });
  expect(settled({ ...gold, toBank: true })).toEqual({ ...gold, toBank: true, raised: [] });
});

test('a top-up is counted, found and settled by itself', () => {
  const home = { ...gold, id: 'home', type: 'Home Loan', toBank: false, date: '2026-11-05' };
  const paid = { ...home, changes: [{ ...topup, toBank: true }] };
  expect([...borrowedToBank(household([paid]))]).toEqual([['2026-12', 50_000]]);
  // Without its own answer it follows the loan.
  expect([...borrowedToBank(household([{ ...home, changes: [topup] }]))]).toEqual([]);
  expect([...borrowedToBank(household([{ ...gold, toBank: true, changes: [topup] }]))]).toEqual([
    ['2026-12', 2_50_000],
  ]);
  const [row] = loansLeftOut(household([paid]), TODAY);
  expect(row).toMatchObject({ id: 't', topup: true, months: ['2027-01'] });
  if (!row) throw new Error('Not found');
  expect(settleLoan(row, true)).toEqual({
    ...home,
    changes: [{ ...topup, toBank: true, raised: ['2027-01'] }],
  });
  expect(withoutReceipt(household([paid]), 't').loans[0]?.changes).toEqual([]);
});
