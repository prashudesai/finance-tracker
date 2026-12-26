import type { TrackerData } from '../../data/repository';
import { EMI_CATEGORY, type Expense, type Loan } from '../../schema/records';
import { roundMoney } from '../calendar';

export const isEmi = (row: { category: string }) => row.category === EMI_CATEGORY;

/**
 * A loan repayment: an EMI or part payment, unless the loan was for lifestyle spending, such as
 * a phone on EMI. It leaves the bank, so month closes count it, but it pays off debt rather than
 * being spent, so spending figures leave it out.
 */
export const isRepayment = (
  row: Pick<Expense, 'category' | 'loanId'>,
  loans: Pick<Loan, 'id' | 'lifestyle'>[],
) => isEmi(row) && !loans.some((loan) => loan.id === row.loanId && loan.lifestyle);

/** The records with loan repayments taken out of expenses, for spending figures. */
export function withoutRepayments<Data extends Pick<TrackerData, 'expenses' | 'loans'>>(
  data: Data,
): Data {
  const spending = data.expenses.filter((row) => !isRepayment(row, data.loans));
  return spending.length === data.expenses.length ? data : { ...data, expenses: spending };
}

/** Loan repayments made each month, keyed by YYYY-MM. */
export function repaymentsByMonth(data: Pick<TrackerData, 'expenses' | 'loans'>) {
  const totals = new Map<string, number>();
  for (const row of data.expenses) {
    if (!isRepayment(row, data.loans)) continue;
    const month = row.date.slice(0, 7);
    totals.set(month, roundMoney((totals.get(month) ?? 0) + row.amount));
  }
  return totals;
}
