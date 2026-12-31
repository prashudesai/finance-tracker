import type { TrackerData } from '../data/repository';
import type { Holding } from '../schema/holdings';
import type { Loan } from '../schema/records';
import { closeMonth, monthCloser } from './analytics/houseExpense';
import { trackingStart } from './analytics/flows';
import { previousMonth, roundMoney } from './calendar';
import type { MonthClose } from './cashflow';

/** Gaps below this are everyday spending nobody records, whatever the household's size. */
const SMALL_GAP = 5_000;
/** How many earlier closed months say what's usual. */
const LOOK_BACK = 6;

export interface BankGap {
  /** Money missing from the bank, or more there than expected. */
  direction: 'missing' | 'extra';
  amount: number;
  /** The usual unrecorded amount in earlier months, or null with too few to say. */
  usual: number | null;
  /** Investments begun that month and not marked as paid from the bank, closest amount first. */
  holdings: Holding[];
  /** Loans begun that month with nothing said of where the money went, closest amount first. */
  loans: Loan[];
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  return sorted.length % 2 ? upper : ((sorted[middle - 1] ?? 0) + upper) / 2;
}

/** The usual unrecorded amount over the closed months before `month`, or null with too few. */
export function usualUnrecorded(closeOf: (month: string) => MonthClose, month: string) {
  const earlier: number[] = [];
  let key = month;
  for (let step = 0; step < LOOK_BACK; step++) {
    key = previousMonth(key);
    const gap = closeOf(key).unrecorded;
    if (gap !== null) earlier.push(Math.max(0, gap));
  }
  return earlier.length >= 2 ? roundMoney(median(earlier)) : null;
}

/**
 * A closed month whose bank balance is far from what the records explain, with the entries
 * that may be the reason. Missing money is unusual at one and a half times the median of
 * earlier months, or without two of those, at a quarter of the month's income. Extra money is
 * always worth a look, since spending that wasn't recorded can't cause it. Null when there is
 * nothing to ask about.
 */
export function bankGap(data: TrackerData, month: string): BankGap | null {
  const { unrecorded, income } = closeMonth(data, month);
  if (unrecorded === null) return null;
  const amount = roundMoney(Math.abs(unrecorded));
  if (amount < SMALL_GAP) return null;

  const usual = usualUnrecorded(monthCloser(data), month);
  const direction = unrecorded > 0 ? 'missing' : 'extra';
  if (direction === 'missing' && amount <= (usual === null ? income * 0.25 : usual * 1.5)) {
    return null;
  }

  const since = trackingStart(data);
  const inMonth = (row: { date: string }) =>
    row.date.startsWith(month) && since !== null && month >= since;
  // An entry larger than the gap can't be the reason for it. Allow for rounding.
  const explains = (value: number) => value > 0 && value <= amount * 1.02 + 1;
  return {
    direction,
    amount,
    usual,
    holdings:
      direction === 'missing'
        ? data.holdings
            .filter(
              (row) =>
                (row.kind === 'investment' || row.kind === 'ppf') &&
                !row.fromBank &&
                inMonth(row) &&
                explains(row.openingInvested),
            )
            .sort((a, b) => b.openingInvested - a.openingInvested)
        : [],
    loans:
      direction === 'extra'
        ? data.loans
            .filter((row) => row.toBank === undefined && inMonth(row) && explains(row.principal))
            .sort((a, b) => b.principal - a.principal)
        : [],
  };
}
