import type { TrackerData } from '../data/repository';
import type { TrackerSettings } from '../schema/settings';
import {
  activeContributions,
  averageContributions,
  contributionsOf,
  trackingStart,
} from './analytics/flows';
import { closeMonth, monthCloser } from './analytics/houseExpense';
import { principalRepaid } from './analytics/netWorth';
import { holdingRows, isPms } from './analytics/positions';
import { repaymentsByMonth, withoutRepayments } from './analytics/repayments';
import { inMonth, inRange, sumAmount } from './analytics/shared';
import {
  daysInMonth,
  financialYearRange,
  financialYearStart,
  previousMonth,
  roundMoney,
} from './calendar';
import { monthTotals } from './cashflow';
import { holdingContributions, holdingPosition } from './holdings';

export function monthlyOverview(data: TrackerData, month: string, today: string) {
  const fy = financialYearStart(month);
  const { start, end } = financialYearRange(fy);
  const close = closeMonth(data, month);
  const savings = (rows: { date: string; amount: number }[], from: string, to: string) =>
    sumAmount(rows.filter((row) => inRange(row.date, from, to)));
  const contributions = activeContributions(data);
  const previous = previousMonth(month);
  const distinctMonths = (rows: { date: string }[]) =>
    new Set(rows.filter((row) => inRange(row.date, start, end)).map((row) => row.date.slice(0, 7)))
      .size;
  const average = (rows: { date: string; amount: number }[]) => {
    const months = distinctMonths(rows);
    return months > 0 ? savings(rows, start, end) / months : 0;
  };
  // Spending leaves out loan repayments; the close still counts them, as they leave the bank.
  const totals = monthTotals(withoutRepayments(data));
  const prior = totals.get(previous);
  const current = totals.get(month);
  return {
    close,
    /** EMIs and part payments on loans this month, which aren't spending. */
    repaid: repaymentsByMonth(data).get(month) ?? 0,
    /**
     * Everything spent in the month, a saved house expense included and loan repayments left
     * out. The close leaves the house expense out, as it's the gap at month end rather than
     * spending that explains it.
     */
    spent: roundMoney(current?.expenses ?? 0),
    savings: sumAmount(contributions.filter((row) => inMonth(row.date, month))),
    averageIncome: average(data.income),
    averageExpenses: average(data.expenses),
    averageSavings: averageContributions(data, month),
    previous,
    spendingChange: current && prior ? current.expenses - prior.expenses : null,
    principalRepaid: principalRepaid(data, today, (date) => inMonth(date, month)),
  };
}

/** A figure's change against last month, as a fraction, and whether that's good news. */
export interface FigureChange {
  change: number;
  better: boolean;
  /** What it's compared with: a whole month (YYYY-MM) or the same day of last month (YYYY-MM-DD). */
  against: string;
}

export interface OverviewTrends {
  /** Up to six months, oldest first, ending with the month shown. Empty with fewer than two. */
  income: { series: number[]; change: FigureChange | null };
  expenses: { series: number[]; change: FigureChange | null };
  savings: { series: number[]; change: FigureChange | null };
  /** The balance after recorded activity at each month's end, and how far it moved this month. */
  balance: { series: number[]; moved: number | null };
}

/**
 * The dashboard's monthly figures over recent months, and each one against last month. A month
 * still running compares spending with the same day of last month, as a whole month would
 * always look higher. Nothing is compared when either month has nothing recorded.
 */
export function overviewTrends(
  data: TrackerData,
  month: string,
  today: string,
  length = 6,
): OverviewTrends {
  const since = trackingStart(data) ?? month;
  const months = [month];
  while (months.length < length && (months[0] ?? month) > since) {
    months.unshift(previousMonth(months[0] ?? month));
  }
  const series = (values: number[]) => (values.length >= 2 ? values.map(roundMoney) : []);
  // Spending leaves out loan repayments; the balance below still counts them.
  const spending = withoutRepayments(data);
  const totals = monthTotals(spending);
  const contributions = activeContributions(data);
  const savedIn = (key: string) => sumAmount(contributions.filter((row) => inMonth(row.date, key)));
  const closeOf = monthCloser(data);
  const previous = previousMonth(month);

  const compare = (now: number, before: number, higherIsBetter: boolean, against: string) => {
    if (!(now > 0) || !(before > 0)) return null;
    const change = (now - before) / before;
    return { change, better: higherIsBetter ? change >= 0 : change <= 0, against };
  };

  // Spending so far against last month by the same day, while the month is still running.
  const running = month === today.slice(0, 7);
  const day = Math.min(
    Number(today.slice(8, 10)),
    daysInMonth(Number(previous.slice(0, 4)), Number(previous.slice(5, 7))),
  );
  const cutoff = `${previous}-${String(day).padStart(2, '0')}`;
  const spentBefore = running
    ? sumAmount(
        spending.expenses.filter((row) => inMonth(row.date, previous) && row.date <= cutoff),
      )
    : (totals.get(previous)?.expenses ?? 0);
  const spentNow = running
    ? sumAmount(spending.expenses.filter((row) => inMonth(row.date, month) && row.date <= today))
    : (totals.get(month)?.expenses ?? 0);

  const closes = months.map((key) => closeOf(key));
  const current = closes[closes.length - 1];
  return {
    income: {
      series: series(months.map((key) => totals.get(key)?.income ?? 0)),
      change: compare(
        totals.get(month)?.income ?? 0,
        totals.get(previous)?.income ?? 0,
        true,
        previous,
      ),
    },
    expenses: {
      series: series(months.map((key) => totals.get(key)?.expenses ?? 0)),
      change: compare(spentNow, spentBefore, false, running ? cutoff : previous),
    },
    savings: {
      series: series(months.map(savedIn)),
      change: compare(savedIn(month), savedIn(previous), true, previous),
    },
    balance: {
      series: series(closes.filter((row) => row.opening !== null).map((row) => row.available)),
      moved:
        current && current.opening !== null
          ? roundMoney(current.available - current.opening)
          : null,
    },
  };
}

/** PMS gain change needs a valuation on or before each month's end. */
export function pmsGainChange(data: TrackerData, month: string) {
  const pms = data.holdings.filter(isPms);
  if (pms.length === 0) return null;
  const endOf = (key: string) => `${key}-31`;
  const gainAt = (date: string) =>
    pms.reduce((sum, holding) => {
      const { gain } = holdingPosition(holding, data, date);
      return sum + gain;
    }, 0);
  const dated = data.valuations.filter((row) => pms.some((item) => item.id === row.holdingId));
  const hasOpening = dated.some((row) => row.date <= endOf(previousMonth(month)));
  const hasClosing = dated.some((row) => inMonth(row.date, month));
  if (!hasOpening || !hasClosing) return null;
  return gainAt(endOf(month)) - gainAt(endOf(previousMonth(month)));
}

export function financialYearsWithData(data: TrackerData, today: string) {
  const years = new Set([financialYearStart(today)]);
  for (const row of [...data.income, ...data.expenses]) years.add(financialYearStart(row.date));
  return [...years].sort((a, b) => b - a);
}

export function financialSummary(data: TrackerData, fy: number, today: string) {
  const { start, end } = financialYearRange(fy);
  const within = <Row extends { date: string }>(rows: Row[]) =>
    rows.filter((row) => inRange(row.date, start, end));
  const income = sumAmount(within(data.income));
  const expenses = sumAmount(within(data.expenses));
  const contributions = within(activeContributions(data));
  const pms = sumAmount(within(contributionsOf(data, isPms)));
  const npsPpf = sumAmount(
    within(contributionsOf(data, (row) => row.kind === 'nps' || row.kind === 'ppf')),
  );
  const rows = holdingRows(data, today);
  const months = (items: { date: string }[]) =>
    new Set(within(items).map((row) => row.date.slice(0, 7))).size;
  const average = (total: number, count: number) => (count > 0 ? total / count : 0);
  const contributed = sumAmount(contributions);
  return {
    income,
    expenses,
    surplus: income - expenses,
    returns: rows.reduce((sum, row) => sum + row.position.gain, 0),
    retirement: rows
      .filter((row) => row.holding.kind !== 'investment')
      .reduce((sum, row) => sum + row.position.current, 0),
    contributions: contributed,
    pms,
    npsPpf,
    remaining: income - expenses - pms - npsPpf,
    incomeMonths: months(data.income),
    expenseMonths: months(data.expenses),
    contributionMonths: months(contributions),
    averageIncome: average(income, months(data.income)),
    averageExpenses: average(expenses, months(data.expenses)),
    averageContributions: average(contributed, months(contributions)),
    expenseRatio: income > 0 ? expenses / income : null,
  };
}

/**
 * Income less expenses for each month of a financial year that has either. The months add up
 * to the year's net cash surplus.
 */
export function surplusTrend(data: Pick<TrackerData, 'income' | 'expenses'>, fy: number) {
  const { start, end } = financialYearRange(fy);
  const months = new Map<string, number>();
  const add = (date: string, amount: number) => {
    if (!inRange(date, start, end)) return;
    const month = date.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + amount);
  };
  for (const row of data.income) add(row.date, row.amount);
  for (const row of data.expenses) add(row.date, -row.amount);
  return [...months]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, value]) => ({ month, value: roundMoney(value) }));
}

export function pmsGainTrend(data: TrackerData) {
  const pms = data.holdings.filter(isPms);
  const dates = [
    ...new Set(
      data.valuations
        .filter((row) => pms.some((item) => item.id === row.holdingId))
        .map((row) => row.date),
    ),
  ].sort();
  return dates.map((date) => ({
    month: date.slice(0, 7),
    value: pms.reduce((sum, holding) => sum + holdingPosition(holding, data, date).gain, 0),
  }));
}

export function memberContributions(data: TrackerData, fy: number) {
  const { start, end } = financialYearRange(fy);
  const totals = new Map<string, number>();
  for (const holding of data.holdings) {
    for (const row of holdingContributions(holding.id, data.contributions)) {
      if (inRange(row.date, start, end)) {
        totals.set(holding.member, (totals.get(holding.member) ?? 0) + row.amount);
      }
    }
  }
  return [...totals].map(([member, amount]) => ({ member, amount }));
}

export const assumptionKeys = (settings: TrackerSettings) => Object.keys(settings.returns);
