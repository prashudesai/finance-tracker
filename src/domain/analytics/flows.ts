import type { TrackerData } from '../../data/repository';
import type { Holding } from '../../schema/holdings';
import type { Loan } from '../../schema/records';
import { addMonths, lastDayOfMonth, roundMoney } from '../calendar';
import { isPms } from './positions';
import { inMonth, inRange, sumAmount } from './shared';

export function activeContributions(data: TrackerData) {
  return data.contributions.filter((row) => !row.skipped);
}

/**
 * What was invested each month out of income received, keyed by YYYY-MM: savings
 * contributions, skipped ones left out, and new holdings paid for from the bank, and PF and NPS too, as those come out of salary
 * before it reaches the bank. Only from when tracking began: contributions entered for
 * earlier months, with no income or spending beside them, weren't paid from tracked income.
 */
export function investedFromIncome(data: TrackerData) {
  const fromSalary = new Set(
    data.holdings.filter((row) => row.kind === 'pf' || row.kind === 'nps').map((row) => row.id),
  );
  const since = trackingStart(data);
  const totals = new Map<string, number>();
  if (since === null) return totals;
  for (const row of activeContributions(data)) {
    if (fromSalary.has(row.holdingId)) continue;
    const month = row.date.slice(0, 7);
    if (month < since) continue;
    totals.set(month, roundMoney((totals.get(month) ?? 0) + row.amount));
  }
  // A new holding paid for from the bank, such as a fresh or renewed FD, left it on its start.
  for (const row of data.holdings) {
    const month = row.date.slice(0, 7);
    if (!row.fromBank || fromSalary.has(row.id) || month < since) continue;
    totals.set(month, roundMoney((totals.get(month) ?? 0) + row.openingInvested));
  }
  return totals;
}

/**
 * Money taken out of investments each month, keyed by YYYY-MM: it lands in the bank, so the
 * month's balance check counts it, but it isn't income, being money already had. Only from
 * when tracking began, like what was invested.
 */
export function withdrawnToBank(data: TrackerData) {
  const ids = new Set(data.holdings.map((row) => row.id));
  const since = trackingStart(data);
  const totals = new Map<string, number>();
  if (since === null) return totals;
  for (const row of data.withdrawals) {
    const month = row.date.slice(0, 7);
    if (!ids.has(row.holdingId) || month < since) continue;
    totals.set(month, roundMoney((totals.get(month) ?? 0) + row.amount));
  }
  return totals;
}

/** An amount a loan brought in: what was borrowed at the start, or a top-up. */
export interface LoanReceipt {
  /** The loan's id, or the top-up's. */
  id: string;
  date: string;
  amount: number;
  topup: boolean;
  /** Whether it was paid into the bank, or undefined when nobody has said. */
  toBank: boolean | undefined;
  raised: string[] | undefined;
}

export const loanReceipts = (loan: Loan): LoanReceipt[] =>
  [
    {
      id: loan.id,
      date: loan.date,
      amount: loan.principal,
      topup: false,
      toBank: loan.toBank,
      raised: loan.raised,
    },
    ...loan.changes
      .filter((change) => change.type === 'topup')
      .map((change) => ({
        id: change.id,
        date: change.date,
        amount: change.amount ?? 0,
        topup: true,
        toBank: change.toBank ?? loan.toBank,
        raised: change.raised,
      })),
  ].filter((row) => row.amount > 0);

/**
 * Loans paid into the bank each month, keyed by YYYY-MM: the amount borrowed on the start
 * date and any top-up, where marked as paid to the bank. Money in, but not income. Only from
 * when tracking began, like what was invested.
 */
export function borrowedToBank(data: TrackerData) {
  const since = trackingStart(data);
  const totals = new Map<string, number>();
  if (since === null) return totals;
  for (const { date, amount, toBank } of data.loans.flatMap(loanReceipts)) {
    const month = date.slice(0, 7);
    if (toBank && month >= since) {
      totals.set(month, roundMoney((totals.get(month) ?? 0) + amount));
    }
  }
  return totals;
}

/** What left the bank for investments in a month, less what came back from them and loans. */
export function netOutgoing(records: TrackerData) {
  const invested = investedFromIncome(records);
  const withdrawn = withdrawnToBank(records);
  const borrowed = borrowedToBank(records);
  return (month: string) =>
    (invested.get(month) ?? 0) - (withdrawn.get(month) ?? 0) - (borrowed.get(month) ?? 0);
}

export function contributionsOf(data: TrackerData, match: (holding: Holding) => boolean) {
  const ids = new Set(data.holdings.filter(match).map((holding) => holding.id));
  return activeContributions(data).filter((row) => ids.has(row.holdingId));
}

/** Money moved to PMS in a month, which leaves the household balance. */
export const pmsTransfers = (data: TrackerData, month: string) =>
  sumAmount(contributionsOf(data, isPms).filter((row) => inMonth(row.date, month)));

/** The first month with income or spending recorded: when someone started tracking. */
export function trackingStart(data: Pick<TrackerData, 'income' | 'expenses'>) {
  // The earliest date, found in one pass: dates compare as text.
  let first: string | null = null;
  for (const rows of [data.income, data.expenses]) {
    for (const row of rows) if (first === null || row.date < first) first = row.date;
  }
  return first === null ? null : first.slice(0, 7);
}

/**
 * Savings contributions per month: the last twelve months' contributions, `month` included,
 * over the months that have any. It counts only from when tracking began, so contributions
 * entered for earlier months don't inflate it. Withdrawals aren't taken off: this is what was
 * put in. Twelve months rather than the financial year, which would start again from nothing
 * each April and take every plan built on it down too.
 */
export function averageContributions(data: TrackerData, month: string) {
  const since = trackingStart(data);
  const yearAgo = averagedFrom(month);
  const from = since && since > yearAgo ? since : yearAgo;
  const rows = activeContributions(data).filter((row) =>
    inRange(row.date, `${from}-01`, lastDayOfMonth(month)),
  );
  const months = new Set(rows.map((row) => row.date.slice(0, 7))).size;
  return months > 0 ? sumAmount(rows) / months : 0;
}

/** The first of the twelve months `averageContributions` looks at, ending with `month`. */
export const averagedFrom = (month: string) => addMonths(`${month}-01`, -11).slice(0, 7);
