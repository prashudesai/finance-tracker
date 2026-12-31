import type { TrackerData } from '../../data/repository';
import { lastDayOfMonth } from '../calendar';
import { balancesByMonth, closeFrom, monthTotals } from '../cashflow';
import { contributionsOf } from './flows';
import { forClosing, monthCloser } from './houseExpense';
import { isPms } from './positions';

/**
 * What a review was signed against. Kept on the figures it always used, PMS alone taken
 * out, so months reviewed before investing was counted aren't marked as changed.
 */
export function monthSigner(household: TrackerData): (month: string) => string {
  const data = forClosing(household);
  const totals = monthTotals(data);
  const balances = balancesByMonth(data);
  const transfers = new Map<string, number>();
  for (const row of contributionsOf(data, isPms)) {
    const month = row.date.slice(0, 7);
    transfers.set(month, (transfers.get(month) ?? 0) + row.amount);
  }
  return (month) => JSON.stringify(closeFrom(totals, balances, month, transfers.get(month) ?? 0));
}

export const monthSignature = (data: TrackerData, month: string) => monthSigner(data)(month);

export function monthReviewStatus(data: TrackerData, month: string) {
  const review = data.monthReviews.find((row) => row.month === month);
  if (!review) return { reviewed: false, changed: false, reviewedAt: null };
  const same = review.signature === monthSignature(data, month);
  return { reviewed: same, changed: !same, reviewedAt: review.reviewedAt };
}

/** Things that need a look, shown as the dashboard's attention bar. */
export const isMonthEnd = (today: string) => today === lastDayOfMonth(today.slice(0, 7));

/** A month can only be closed on its last day or later. */
export const canCloseMonth = (month: string, today: string) =>
  month < today.slice(0, 7) || (month === today.slice(0, 7) && isMonthEnd(today));

/** Months missing a balance or a review, newest first. */
export function monthsToReview(household: TrackerData, today: string) {
  const current = today.slice(0, 7);
  const closeOf = monthCloser(household);
  const signatureOf = monthSigner(household);
  const reviews = new Map(
    [...household.monthReviews].reverse().map((row) => [row.month, row.signature]),
  );
  const recorded = new Set(household.monthlyBalances.map((row) => row.month));
  const first = [...recorded].sort()[0];
  const months = [...monthTotals(household).keys()].filter(
    (month) => month <= current && (!first || month >= first),
  );
  return [...new Set([...months, ...recorded])]
    .filter((month) => month <= current)
    .filter((month) => {
      const close = closeOf(month);
      // A running month only needs its opening balance until its last day.
      if (month === current && !isMonthEnd(today)) return close.opening === null;
      return !close.complete || reviews.get(month) !== signatureOf(month);
    })
    .sort()
    .reverse();
}
