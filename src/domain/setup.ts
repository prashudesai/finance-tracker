import type { TrackerData } from '../data/repository';
import { monthCloser } from './analytics/houseExpense';
import { roundMoney } from './calendar';

/** What a new tracker needs before its figures mean much, in the order setup asks. */
export const SETUP_BASICS = ['cash', 'investment', 'balance'] as const;
export type SetupBasic = (typeof SETUP_BASICS)[number];

/** Which basics are recorded: income or spending, an investment, and a bank balance. */
export const setupProgress = (data: TrackerData): Record<SetupBasic, boolean> => ({
  cash: data.income.length > 0 || data.expenses.length > 0,
  investment: data.holdings.length > 0 || data.gratuityAccounts.length > 0,
  balance: data.monthlyBalances.length > 0,
});

/** Nothing that any page could show a figure for. */
export const isEmptyTracker = (data: TrackerData) =>
  data.loans.length === 0 && Object.values(setupProgress(data)).every((done) => !done);

/**
 * The month's opening balance worked back from what the bank holds today, so entries already
 * recorded this month aren't counted twice. When more came in than is left, the month opens at
 * zero and `spent` is the least that must have gone out without being recorded.
 */
export function openingFromToday(data: TrackerData, month: string, bankToday: number) {
  const others = data.monthlyBalances.filter((row) => row.month !== month);
  const moved = monthCloser({ ...data, monthlyBalances: others })(month).available;
  const opening = roundMoney(bankToday - moved);
  return opening >= 0 ? { opening, spent: 0 } : { opening: 0, spent: -opening };
}
