import type { RecordWrite, TrackerData } from '../data/repository';
import { houseExpenseToSave, monthCloser, savedHouseExpenseId } from './analytics/houseExpense';
import { monthSignature, monthsToReview } from './analytics/reviews';
import { bankGap } from './bankGap';

/**
 * Marks a month reviewed as it stands. Its unrecorded house expense is saved as an expense, one
 * saved earlier is brought up to date, and one no longer needed is removed.
 */
export function reviewWrites(data: TrackerData, month: string, today: string): RecordWrite[] {
  const toSave = houseExpenseToSave(data, month);
  const saved = data.expenses.find((row) => row.id === savedHouseExpenseId(month));
  const id = `month_${month}`;
  return [
    ...(toSave
      ? [{ type: 'set' as const, collection: 'expenses' as const, id: toSave.id, value: toSave }]
      : saved
        ? [{ type: 'delete' as const, collection: 'expenses' as const, id: saved.id }]
        : []),
    {
      type: 'set',
      collection: 'monthReviews',
      id,
      value: { id, month, signature: monthSignature(data, month), reviewedAt: today },
    },
  ];
}

export interface ReviewList {
  /** Nothing unusual, so these can be marked together. `unrecorded` is what gets saved. */
  ready: { month: string; unrecorded: number }[];
  /** The bank is far from what the records explain. */
  gaps: { month: string; direction: 'missing' | 'extra'; amount: number }[];
  /** An opening or closing bank balance isn't entered yet. */
  needBalance: string[];
}

/** The months waiting for a review, by what each one needs, newest first. */
export function reviewList(data: TrackerData, today: string): ReviewList {
  const closeOf = monthCloser(data);
  const list: ReviewList = { ready: [], gaps: [], needBalance: [] };
  for (const month of monthsToReview(data, today)) {
    if (!closeOf(month).complete) {
      list.needBalance.push(month);
      continue;
    }
    const gap = bankGap(data, month);
    if (gap) list.gaps.push({ month, direction: gap.direction, amount: gap.amount });
    else list.ready.push({ month, unrecorded: houseExpenseToSave(data, month)?.amount ?? 0 });
  }
  return list;
}
