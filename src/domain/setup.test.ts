import { expect, test } from 'vitest';
import { emptyTrackerData, type TrackerData } from '../data/repository';
import { bankBalances } from './analytics/netWorth';
import { isEmptyTracker, openingFromToday, setupProgress } from './setup';

const MONTH = '2026-12';
const data = (rows: Partial<TrackerData> = {}): TrackerData => ({ ...emptyTrackerData(), ...rows });
const salary = { id: 'i', date: '2026-12-01', member: 'A', source: 'Salary', amount: 120_000 };
const rent = {
  id: 'e',
  date: '2026-12-02',
  category: 'House Rent',
  subcategory: '',
  amount: 30_000,
  isAnnual: false,
};

test('with nothing recorded, the month opened with what is there today', () => {
  expect(openingFromToday(data(), MONTH, 50_000)).toEqual({ opening: 50_000, spent: 0 });
});

test('the opening balance leaves the bank at what was typed', () => {
  const records = data({ income: [salary], expenses: [rent] });
  const { opening } = openingFromToday(records, MONTH, 250_000);
  expect(opening).toBe(160_000);
  const saved = data({ ...records, monthlyBalances: [{ month: MONTH, startBalance: opening }] });
  expect(bankBalances(saved)(MONTH)).toBe(250_000);
  // Setting it again replaces the earlier one, rather than adding to it.
  expect(openingFromToday(saved, MONTH, 250_000).opening).toBe(160_000);
});

test('more in than is left says how much must have been spent', () => {
  expect(openingFromToday(data({ income: [salary] }), MONTH, 10_000)).toEqual({
    opening: 0,
    spent: 110_000,
  });
});

test('progress and emptiness follow the records', () => {
  expect(isEmptyTracker(data())).toBe(true);
  const some = data({ expenses: [rent] });
  expect(setupProgress(some)).toEqual({ cash: true, investment: false, balance: false });
  expect(isEmptyTracker(some)).toBe(false);
});
