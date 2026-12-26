import type { TrackerData } from '../data/repository';
import type { Holding, Valuation } from '../schema/holdings';
import { holdingContributions, holdingWithdrawals } from './holdings';
import { roundMoney } from './calendar';

/** One day's price of a fund's unit, its NAV. */
export interface FundPrice {
  date: string;
  price: number;
}

/** The first price on or after a date: what money put in that day buys at. */
const priceFrom = (prices: readonly FundPrice[], date: string) =>
  prices.find((row) => row.date >= date) ?? null;

/**
 * Units held on a date: those counted on the day the units were entered, plus what each later
 * contribution bought and less what each withdrawal sold, at that day's price. Null when a
 * price it needs isn't there.
 */
export function unitsOn(
  holding: Holding,
  data: Pick<TrackerData, 'contributions' | 'withdrawals'>,
  prices: readonly FundPrice[],
  date: string,
): number | null {
  const fund = holding.fund;
  if (!fund) return null;
  // The last price can be older than the count of units, as on a weekend. The units are the
  // same unless something moved between the two.
  if (date < fund.asOf) {
    const between = (row: { date: string }) => row.date > date && row.date <= fund.asOf;
    return holdingContributions(holding.id, data.contributions).some(between) ||
      holdingWithdrawals(holding.id, data.withdrawals).some(between)
      ? null
      : fund.units;
  }
  const after = (row: { date: string }) => row.date > fund.asOf && row.date <= date;
  let units = fund.units;
  const moves = [
    ...holdingContributions(holding.id, data.contributions)
      .filter(after)
      .map((row) => ({ date: row.date, amount: row.amount })),
    ...holdingWithdrawals(holding.id, data.withdrawals)
      .filter(after)
      .map((row) => ({ date: row.date, amount: -row.amount })),
  ];
  for (const move of moves) {
    const at = priceFrom(prices, move.date);
    if (!at || at.date > date) return null;
    units += move.amount / at.price;
  }
  return Math.max(0, units);
}

export type PriceUpdate =
  | { kind: 'update'; valuation: Valuation }
  /** A value check on or after the price's date is already newer. */
  | { kind: 'current' }
  | { kind: 'unavailable' };

/**
 * The value check a fund's latest price gives, dated the day of that price, so anything added
 * after it still counts on top. A check already on that day or later is left alone. The id
 * comes from the holding and the day, so two devices updating together save one check.
 */
export function priceUpdate(
  holding: Holding,
  data: Pick<TrackerData, 'contributions' | 'withdrawals' | 'valuations'>,
  history: readonly FundPrice[],
  today: string,
): PriceUpdate {
  const prices = history
    .filter((row) => row.date <= today && row.price > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  const latest = prices.at(-1);
  if (!holding.fund || !latest) return { kind: 'unavailable' };
  // A holding bought since the last price keeps the value it was entered with until the next.
  if (latest.date < holding.date) return { kind: 'current' };
  if (data.valuations.some((row) => row.holdingId === holding.id && row.date >= latest.date)) {
    return { kind: 'current' };
  }
  // A contribution made since the last price waits for the next one to count in units.
  const units = unitsOn(holding, data, prices, latest.date);
  if (units === null) return { kind: latest.date < holding.fund.asOf ? 'current' : 'unavailable' };
  return {
    kind: 'update',
    valuation: {
      id: `nav-${holding.id}-${latest.date}`.slice(0, 100),
      holdingId: holding.id,
      date: latest.date,
      value: roundMoney(units * latest.price),
    },
  };
}
