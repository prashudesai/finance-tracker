import type { TrackerData } from '../../data/repository';
import {
  financialYearRange,
  financialYearStart,
  lastDayOfMonth,
  nextMonth,
  previousMonth,
  roundMoney,
} from '../calendar';
import { balancesByMonth } from '../cashflow';
import { holdingValue, latestValuation } from '../holdings';
import { isLoanFailure } from '../loan/types';
import { rebuildLoan } from '../loan';
import { loanPayments } from '../recurring';
import { summarizeLoans, totalOutstanding } from '../summary';
import { borrowedToBank, investedFromIncome, withdrawnToBank } from './flows';
import { monthCloser } from './houseExpense';
import { holdingRows, isMarket } from './positions';
import { inRange } from './shared';

/**
 * Net worth: investments and money in the bank, less loans. `assets` is the investments alone,
 * as goals and the retirement planner count only those. The bank balance is the household's,
 * so `bank: false` leaves it out, as one person's figures do.
 */
export function netWorth(data: TrackerData, today: string, { bank = true } = {}) {
  const assets = holdingRows(data, today).reduce((sum, row) => sum + row.position.current, 0);
  const cash = bank ? (bankBalances(data)(today.slice(0, 7)) ?? 0) : 0;
  const debts = totalOutstanding(summarizeLoans(data, today));
  const owned = assets + cash;
  const total = owned + debts;
  return {
    assets,
    bank: cash,
    owned,
    debts,
    netWorth: owned - debts,
    assetShare: total > 0 ? owned / total : 0,
  };
}

/**
 * Money in the bank at the end of a month, or so far in the running one: its closing balance
 * when that's set, otherwise the last opening balance carried forward through each month's
 * income, spending and money moved, never below zero. Null before any balance is set.
 */
export function bankBalances(data: TrackerData): (month: string) => number | null {
  const close = monthCloser(data);
  const balances = balancesByMonth(data);
  const known = [...balances.keys()].sort();
  return (month) => {
    const closing = balances.get(nextMonth(month));
    if (closing !== undefined) return closing;
    const from = known.filter((row) => row <= month).at(-1);
    if (from === undefined) return null;
    let total = 0;
    for (let row = from; row <= month; row = nextMonth(row)) total += close(row).available;
    return Math.max(0, roundMoney(total));
  };
}

/** The bank balance a month started with, and what's in the bank at its end or so far. */
export interface MonthBank {
  started: number | null;
  now: number | null;
}

/** For one person's view, as money in the bank is the household's. */
export const NO_BANK: MonthBank = { started: null, now: null };

export function monthBank(data: TrackerData, month: string): MonthBank {
  const bankAt = bankBalances(data);
  return { started: bankAt(previousMonth(month)), now: bankAt(month) };
}

/**
 * What's left of a month to spend or invest: the money in the bank, which counts what the month
 * started with. Without a bank balance it's `added`, the month's own money in less money out.
 * The bank never goes below zero, so `short` is what went out beyond what it held.
 */
export function leftInMonth({ started, now }: MonthBank, added: number) {
  return {
    left: now ?? added,
    short: started !== null && now === 0 ? Math.max(0, roundMoney(-(started + added))) : 0,
  };
}

export interface NetWorthPoint {
  month: string;
  assets: number;
  debts: number;
  netWorth: number;
  /** A market holding had no value update this month, so its figure is carried forward. */
  estimated: boolean;
}

const HISTORY_MONTHS = 60;

/** Worked out from records each time, so correcting the past corrects the whole chart. */
export function netWorthHistory(
  data: TrackerData,
  today: string,
  limit = HISTORY_MONTHS,
  { bank = true } = {},
): NetWorthPoint[] {
  const cash = bank ? bankBalances(data) : () => null;
  const starts = [...data.holdings, ...data.loans].map((row) => row.date.slice(0, 7)).sort();
  const current = today.slice(0, 7);
  const first = starts[0];
  if (!first || first > current) return [];
  const months = [current];
  while (months.length < limit && (months[0] ?? current) > first) {
    months.unshift(previousMonth(months[0] ?? current));
  }
  // Only loan payments matter here, so every month needn't scan all spending.
  const payments = data.expenses.filter((row) => row.loanId);
  return months.map((month) => {
    const date = month === current ? today : lastDayOfMonth(month);
    // Accounts count from their start date, and only what had happened by then applies.
    const holdings = data.holdings.filter((row) => row.date <= date);
    const loans = data.loans
      .filter((row) => row.date <= date)
      .map((row) => ({ ...row, changes: row.changes.filter((item) => item.date <= date) }));
    const expenses = payments.filter((row) => row.date <= date);
    // Investments and money in the bank.
    const assets =
      holdings.reduce((sum, row) => sum + holdingValue(row, data, date), 0) + (cash(month) ?? 0);
    const debts = totalOutstanding(summarizeLoans({ loans, expenses }, date));
    const value = assets - debts;
    const estimated = holdings
      .filter((row) => isMarket(row, data.settings[0]))
      .some((row) => latestValuation(row.id, data.valuations, date)?.date.slice(0, 7) !== month);
    return { month, assets, debts, netWorth: value, estimated };
  });
}

export interface BalanceHistoryRow {
  month: string;
  opening: number;
  income: number;
  expenses: number;
  /** Invested from the bank, PMS included. */
  invested: number;
  /** Money back from investments and loans paid into the bank: in, but not income. */
  moneyIn: number;
  surplus: number;
  houseExpense: number | null;
}

/** Completed months of a financial year that have a recorded balance, newest first. */
export function balanceHistory(data: TrackerData, fy: number, today: string): BalanceHistoryRow[] {
  const { start, end } = financialYearRange(fy);
  const current = today.slice(0, 7);
  const closeOf = monthCloser(data);
  const invested = investedFromIncome(data);
  const withdrawn = withdrawnToBank(data);
  const borrowed = borrowedToBank(data);
  return data.monthlyBalances
    .filter(({ month }) => month < current && inRange(`${month}-01`, start, end))
    .map(({ month, startBalance }) => {
      const close = closeOf(month);
      return {
        month,
        opening: startBalance,
        income: close.income,
        expenses: close.expenses,
        invested: invested.get(month) ?? 0,
        moneyIn: roundMoney((withdrawn.get(month) ?? 0) + (borrowed.get(month) ?? 0)),
        surplus: close.available,
        houseExpense: close.unrecorded,
      };
    })
    .sort((a, b) => b.month.localeCompare(a.month));
}

/** The current financial year, and any earlier one with a recorded balance. */
export function balanceYears(data: TrackerData, today: string) {
  const current = financialYearStart(today);
  const years = data.monthlyBalances.map(({ month }) => financialYearStart(month));
  return [...new Set([current, ...years])].filter((year) => year <= current).sort((a, b) => b - a);
}

/** Principal repaid across loans within a period, from each loan's replayed history. */
export function principalRepaid(
  data: TrackerData,
  today: string,
  match: (date: string) => boolean,
) {
  let total = 0;
  for (const loan of data.loans) {
    const payments = loanPayments(data.expenses, loan.id);
    const ledger = rebuildLoan(loan, payments, { asOf: today });
    if (isLoanFailure(ledger)) continue;
    const dates = new Map(payments.map((row) => [row.id, row.date]));
    for (const split of ledger.payments) {
      if (match(dates.get(split.id) ?? '')) total += split.principalPaid;
    }
  }
  return total;
}

export function debtProgress(data: TrackerData, today: string) {
  const loans = summarizeLoans(data, today);
  const remaining = totalOutstanding(loans);
  const borrowed = loans.reduce((sum, loan) => sum + (loan.ledger?.totalPrincipal ?? 0), 0);
  const paid = Math.max(0, borrowed - remaining);
  return { paid, remaining, paidShare: borrowed > 0 ? paid / borrowed : 0 };
}
