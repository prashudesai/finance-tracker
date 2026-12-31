import type { TrackerData } from '../data/repository';
import type { Withdrawal } from '../schema/holdings';
import type { MonthlyBalance } from '../schema/records';
import { trackingStart } from './analytics/flows';
import { monthCloser } from './analytics/houseExpense';
import { usualUnrecorded } from './bankGap';
import { addMonths, nextMonth } from './calendar';
import { balancesAfter, replaceBalances, shiftBalances } from './cashflow';

/** How long a withdrawal the bank balance leaves out is asked about. */
export const ASK_MONTHS = 3;

/** Whether money moved in a month changes the bank: tracking had begun, with a balance set. */
export function bankCounts(data: TrackerData, month: string) {
  const since = trackingStart(data);
  return since !== null && month >= since && data.monthlyBalances.some((row) => row.month <= month);
}

/**
 * The bank balances typed in for after a withdrawal that don't seem to include it, by month.
 * Money taken out of an investment is there to spend or invest, so it belongs in the bank
 * unless the next balance already has it: that balance is then higher than the records
 * explain, once the household's usual unrecorded spending is allowed for. `data` leaves the
 * withdrawal itself out.
 */
export function monthsToRaise(
  data: TrackerData,
  { date, amount }: Pick<Withdrawal, 'date' | 'amount'>,
): string[] {
  const month = date.slice(0, 7);
  const later = balancesAfter(data.monthlyBalances, date);
  const next = later[0];
  const from = data.monthlyBalances
    .map((row) => row.month)
    .filter((key) => key <= month)
    .sort()
    .at(-1);
  // Before balances were kept, the first one typed in is simply what the bank held.
  if (!next || from === undefined || !bankCounts(data, month)) return [];
  const closeOf = monthCloser(data);
  let expected = 0;
  let months = 0;
  for (let key = from; key < next.month; key = nextMonth(key)) {
    expected += closeOf(key).available;
    months += 1;
  }
  const usual = (usualUnrecorded(closeOf, from) ?? 0) * months;
  const extra = next.startBalance - (expected - usual);
  return extra >= amount / 2 ? [] : later.map((row) => row.month);
}

/** The balances with an amount added to the months named, as they'd be once it's saved. */
export function raisedBalances(
  balances: readonly MonthlyBalance[],
  months: readonly string[],
  by: number,
): MonthlyBalance[] {
  return replaceBalances(balances, shiftBalances(balances, [{ months, by }]));
}

export interface LeftOut {
  withdrawal: Withdrawal;
  /** The balances to add it to. */
  months: string[];
}

/**
 * Recent withdrawals that a bank balance typed in later seems to leave out, so they're being
 * taken for unrecorded spending. One already settled, either way, isn't asked about again.
 */
export function leftOutOfBank(data: TrackerData, today: string): LeftOut[] {
  const holdings = new Set(data.holdings.map((row) => row.id));
  const since = addMonths(today, -ASK_MONTHS);
  return data.withdrawals
    .filter((row) => row.raised === undefined && row.date >= since && holdings.has(row.holdingId))
    .map((withdrawal) => ({
      withdrawal,
      months: monthsToRaise(
        { ...data, withdrawals: data.withdrawals.filter((row) => row.id !== withdrawal.id) },
        withdrawal,
      ),
    }))
    .filter((row) => row.months.length > 0)
    .sort((a, b) => b.withdrawal.date.localeCompare(a.withdrawal.date));
}
