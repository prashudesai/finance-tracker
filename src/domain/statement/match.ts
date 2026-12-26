import type { Expense, Income } from '../../schema/records';
import { roundMoney, toDayNumber } from '../calendar';
import type { StatementLine } from '../statement';
import { payeeOf } from './suggest';

// ---------------------------------------------------------------------------------------------
// Already recorded

/** What an expense cost when it was paid, before refunds came off it. */
export const paidAmount = (row: Pick<Expense, 'amount' | 'refunds'>) =>
  roundMoney(row.amount + (row.refunds ?? []).reduce((sum, refund) => sum + refund.amount, 0));

/** Days either side of a statement date that a record may sit on and still be the same. */
const NEAR_DAYS = 3;

/**
 * Lines already recorded: an income for money in, or an expense for money out, of the same
 * amount within three days. Each record matches one line at most, the closest date first, so
 * two equal payments in a week match two records, not one.
 */
export function alreadyRecorded(
  lines: Pick<StatementLine, 'line' | 'date' | 'amount' | 'direction'>[],
  records: {
    income: Pick<Income, 'id' | 'date' | 'amount'>[];
    expenses: Pick<Expense, 'id' | 'date' | 'amount' | 'refunds'>[];
  },
): Map<number, string> {
  const used = new Set<string>();
  const found = new Map<number, string>();
  const pairs: { line: number; id: string; distance: number }[] = [];
  for (const row of lines) {
    // A statement shows what was paid, before any refund taken off the expense since.
    const pool =
      row.direction === 'in'
        ? records.income
        : records.expenses.map((record) => ({ ...record, amount: paidAmount(record) }));
    for (const record of pool) {
      if (Math.abs(record.amount - row.amount) > 0.5) continue;
      const distance = Math.abs(toDayNumber(record.date) - toDayNumber(row.date));
      if (distance <= NEAR_DAYS) pairs.push({ line: row.line, id: record.id, distance });
    }
  }
  pairs.sort((a, b) => a.distance - b.distance || a.line - b.line);
  for (const pair of pairs) {
    if (used.has(pair.id) || found.has(pair.line)) continue;
    used.add(pair.id);
    found.set(pair.line, pair.id);
  }
  return found;
}

// ---------------------------------------------------------------------------------------------
// Refunds

/** Refunds later than this after a purchase are too far off to match safely. */
const REFUND_DAYS = 120;

const REFUND_WORDS =
  /refunds?|reversals?|reversed|chargeback|cashback|returns?|returned|credited|credit|merchant|\brfnd\b|\brev\b/gi;

/** The first word of who was paid, so AMAZON REFUND and AMAZON PAY INDIA are the same seller. */
export const sellerOf = (description: string) =>
  payeeOf(description.replace(REFUND_WORDS, ' ')).split(' ')[0] ?? '';

export interface Purchase {
  key: string;
  date: string;
  /** What's left of it after refunds already taken off. */
  amount: number;
  description: string;
}

/**
 * The purchase each refund came from: the same seller, up to 120 days earlier, for at least the
 * refund's amount. A purchase of exactly that amount comes first, then the latest. Several
 * refunds can come off one purchase, never more than it cost. A refund with no match is left
 * out of the result rather than guessed, and so is cashback, which returns no purchase.
 */
export function matchRefunds(
  refunds: Pick<StatementLine, 'line' | 'date' | 'amount' | 'description'>[],
  purchases: Purchase[],
): Map<number, string> {
  const left = new Map(purchases.map((row) => [row.key, row.amount]));
  const sellers = new Map(purchases.map((row) => [row.key, sellerOf(row.description)]));
  const found = new Map<number, string>();
  for (const refund of refunds) {
    const seller = sellerOf(refund.description);
    if (!seller || /cash ?back/i.test(refund.description)) continue;
    const best = purchases
      .filter((row) => {
        const days = toDayNumber(refund.date) - toDayNumber(row.date);
        return (
          sellers.get(row.key) === seller &&
          days >= 0 &&
          days <= REFUND_DAYS &&
          (left.get(row.key) ?? 0) >= refund.amount - 0.5
        );
      })
      .sort((a, b) => {
        const exact = (row: Purchase) =>
          Math.abs((left.get(row.key) ?? 0) - refund.amount) <= 0.5 ? 0 : 1;
        return exact(a) - exact(b) || b.date.localeCompare(a.date);
      })[0];
    if (!best) continue;
    found.set(refund.line, best.key);
    left.set(best.key, roundMoney((left.get(best.key) ?? 0) - refund.amount));
  }
  return found;
}

/** Refund lines already taken off an expense, by an earlier import of the same statement. */
export function refundsRecorded(
  refunds: Pick<StatementLine, 'line' | 'date' | 'amount'>[],
  expenses: Pick<Expense, 'id' | 'refunds'>[],
): Map<number, string> {
  const taken = expenses.flatMap((row) =>
    (row.refunds ?? []).map((refund) => ({ ...refund, id: row.id, used: false })),
  );
  const found = new Map<number, string>();
  for (const line of refunds) {
    const match = taken.find(
      (row) => !row.used && row.date === line.date && Math.abs(row.amount - line.amount) <= 0.5,
    );
    if (!match) continue;
    match.used = true;
    found.set(line.line, match.id);
  }
  return found;
}
