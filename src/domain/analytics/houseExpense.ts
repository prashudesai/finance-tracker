import type { TrackerData } from '../../data/repository';
import type { Expense } from '../../schema/records';
import { lastDayOfMonth, roundMoney } from '../calendar';
import { balancesByMonth, closeFrom, monthClose, type MonthClose, monthTotals } from '../cashflow';
import { netOutgoing } from './flows';

export const HOUSE_EXPENSE = 'Unrecorded house expense';

const HOUSE_EXPENSE_ID = 'house-expense-';

const SAVED_HOUSE_EXPENSE_ID = 'unrecorded-';

/** A house expense worked out from the bank balances, which can't be edited on its own. */
export const isHouseExpense = (row: Pick<Expense, 'id'>) => row.id.startsWith(HOUSE_EXPENSE_ID);

/** The entry a month review saves its house expense under, one per month. */
export const savedHouseExpenseId = (month: string) => `${SAVED_HOUSE_EXPENSE_ID}${month}`;

const isSavedHouseExpense = (row: Pick<Expense, 'id'>) => row.id.startsWith(SAVED_HOUSE_EXPENSE_ID);

/** A house expense, worked out or saved at review: the gap at month end, not spending. */
export const isAnyHouseExpense = (row: Pick<Expense, 'id'>) =>
  isHouseExpense(row) || isSavedHouseExpense(row);

/**
 * Records for closing a month. A house expense, worked out or saved at review, is the gap
 * itself, not spending that explains it, so it's left out: the gap, the available balance and
 * the review's signature are the same before and after it's saved.
 */
export const forClosing = (data: TrackerData): TrackerData =>
  data.expenses.some(isAnyHouseExpense)
    ? { ...data, expenses: data.expenses.filter((row) => !isAnyHouseExpense(row)) }
    : data;

/**
 * A month's close: what the bank balance should be after income, recorded expenses and
 * everything invested from income, PMS included, plus anything taken out of investments
 * and any loan paid into the bank.
 * What's missing at the closing balance is house expense, spending that was never recorded.
 */
export const closeMonth = (data: TrackerData, month: string) => {
  const records = forClosing(data);
  return monthClose(records, month, netOutgoing(records)(month));
};

/**
 * How a month's closing balance would add up, to show while it's typed: what the month opened
 * with, what the records say moved, and so what should be left. `unrecorded` is what's missing
 * from that, negative when there's more than expected, and null until there's an amount. Null
 * without an opening balance, as nothing can be worked out.
 */
export function checkClosing(data: TrackerData, month: string, closing: number | null) {
  const { opening, available } = closeMonth(data, month);
  if (opening === null) return null;
  return {
    opening,
    moved: roundMoney(available - opening),
    expected: roundMoney(available),
    unrecorded: closing === null ? null : roundMoney(available - closing),
  };
}

/** Each month's figures from one pass over the records, for work across many months. */
export function monthCloser(data: TrackerData): (month: string) => MonthClose {
  const records = forClosing(data);
  const totals = monthTotals(records);
  const balances = balancesByMonth(records);
  const outgoing = netOutgoing(records);
  return (month) => closeFrom(totals, balances, month, outgoing(month));
}

/**
 * What a month review saves: the month's house expense as an entry on its last day, or
 * null when the bank held as much as expected, or more, or the month isn't closed.
 */
export function houseExpenseToSave(data: TrackerData, month: string): Expense | null {
  const { unrecorded } = closeMonth(data, month);
  if (unrecorded === null || roundMoney(unrecorded) <= 0) return null;
  return {
    id: savedHouseExpenseId(month),
    date: lastDayOfMonth(month),
    category: HOUSE_EXPENSE,
    subcategory: '',
    amount: roundMoney(unrecorded),
    isAnnual: false,
    notes: 'Confirmed at month review, from the bank balances',
  };
}

/**
 * Each closed month's house expense as an expense on its last day, always worked out from
 * the household's balances as they are now, whether or not the month was reviewed: a
 * forgotten expense added later, or a balance corrected, changes it at once. A closing
 * balance above what was expected adds nothing.
 */
export function houseExpenses(household: TrackerData): Expense[] {
  const closeOf = monthCloser(household);
  return household.monthlyBalances.flatMap(({ month }) => {
    const { unrecorded } = closeOf(month);
    if (unrecorded === null || roundMoney(unrecorded) <= 0) return [];
    return [
      {
        id: `${HOUSE_EXPENSE_ID}${month}`,
        date: lastDayOfMonth(month),
        category: HOUSE_EXPENSE,
        subcategory: 'Not recorded, from bank balances',
        amount: roundMoney(unrecorded),
        isAnnual: false,
      },
    ];
  });
}

/**
 * Records for working out spending: recorded expenses and each month's house expense. A
 * house expense saved at review is the record of it, kept in the list, but it can go out of
 * date until the month is reviewed again, so the current figure stands in for it here and
 * it is never counted twice.
 */
export function withHouseExpenses(view: TrackerData, household: TrackerData): TrackerData {
  const derived = houseExpenses(household);
  const saved = view.expenses.some(isSavedHouseExpense);
  if (derived.length === 0 && !saved) return view;
  return {
    ...view,
    expenses: [...view.expenses.filter((row) => !isSavedHouseExpense(row)), ...derived],
  };
}

/** Recorded expenses plus unrecorded house spending, once a month's balances are known. */
export function fullHouseExpense(data: TrackerData, month: string) {
  const close = closeMonth(data, month);
  return close.unrecorded === null ? close.expenses : close.expenses + close.unrecorded;
}
