import type { TrackerData } from '../../data/repository';
import type { Expense } from '../../schema/records';
import { isEmi } from '../analytics/repayments';
import { trackingStart } from '../analytics/flows';
import { monthTotals } from '../cashflow';

export const CATEGORY_MIN_DIFF = 1_000;

export const sum = (rows: { amount: number }[]) =>
  rows.reduce((total, row) => total + row.amount, 0);

export const within = (date: string, month: string) => date.startsWith(month);

/** Everyday spending: not EMIs, not yearly bills, not scheduled payments. */
export const everyday = (row: Expense) => !isEmi(row) && !row.isAnnual && !row.recurringRuleId;

export const savingsRate = ({ income, expenses }: { income: number; expenses: number }) =>
  income > 0 ? (income - expenses) / income : null;

export const complete = (data: TrackerData, today: string) => {
  const current = today.slice(0, 7);
  const since = trackingStart(data);
  return [...monthTotals(data)]
    .filter(([month, totals]) => month < current && (!since || month >= since) && totals.income > 0)
    .sort(([a], [b]) => a.localeCompare(b));
};
