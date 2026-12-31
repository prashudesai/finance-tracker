import type { TrackerData } from '../data/repository';
import type { Loan, MonthlyBalance } from '../schema/records';
import { loanReceipts, type LoanReceipt } from './analytics/flows';
import { addMonths } from './calendar';
import { balancesAfter } from './cashflow';
import { ASK_MONTHS, bankCounts, monthsToRaise } from './withdrawnMoney';

/** A loan's name: its type, with "loan" added when the type doesn't say it. */
export const loanName = (type: string) => (/loan/i.test(type) ? type : `${type} loan`);

/** Loans paid straight to a builder, dealer or college, or that never pay money out. */
const PAID_ELSEWHERE =
  /home|hous|flat|plot|vehicle|\bcar\b|auto|bike|wheeler|scooter|tractor|educat|student|card|emi\b/i;

/** Whether a kind of loan is usually paid into the borrower's bank, as a gold loan is. */
export const usuallyReachesBank = (type: string) => !PAID_ELSEWHERE.test(type);

/** The records without one of a loan's amounts, to judge a bank balance by the rest. */
export const withoutReceipt = (data: TrackerData, id: string): TrackerData => ({
  ...data,
  loans: data.loans.map((loan) =>
    loan.id === id
      ? { ...loan, principal: 0 }
      : loan.changes.some((change) => change.id === id)
        ? { ...loan, changes: loan.changes.filter((change) => change.id !== id) }
        : loan,
  ),
});

export interface Reach {
  /** Bank balances typed in for after the money came, which may have it already. */
  later: MonthlyBalance[];
  /** Whether they do: worked out from the records, unless `picked`. */
  inBank: 'yes' | 'no';
  /** The months whose balance goes up by the amount. */
  raised: string[];
}

/** What borrowed money paid into the bank does to the balances typed in for after it. */
export function reachBank(
  data: TrackerData,
  received: { date: string; amount: number },
  picked: 'yes' | 'no' | null,
): Reach {
  const later = bankCounts(data, received.date.slice(0, 7))
    ? balancesAfter(data.monthlyBalances, received.date)
    : [];
  const inBank = picked ?? (monthsToRaise(data, received).length > 0 ? 'no' : 'yes');
  return { later, inBank, raised: inBank === 'no' ? later.map((row) => row.month) : [] };
}

/** The balances a loan raised, to bring back down when it or its top-ups go. */
export const loanRaises = (loan: Loan) =>
  loanReceipts(loan).map(({ raised, amount }) => ({ months: raised, by: -amount }));

export interface LoanLeftOut extends LoanReceipt {
  loan: Loan;
  /** The balances to add it to. */
  months: string[];
}

/**
 * Borrowed money the bank seems to leave out: a loan of a kind paid into the bank with nothing
 * said of where it went, or one paid in that a balance typed in later doesn't have. A loan
 * already settled, either way, isn't asked about again.
 */
export function loansLeftOut(data: TrackerData, today: string): LoanLeftOut[] {
  const recent = addMonths(today, -ASK_MONTHS);
  return data.loans
    .flatMap((loan) => loanReceipts(loan).map((receipt) => ({ ...receipt, loan })))
    .filter(
      ({ loan, date, toBank, raised }) =>
        date <= today &&
        bankCounts(data, date.slice(0, 7)) &&
        (toBank === undefined
          ? usuallyReachesBank(loan.type) && !loan.lifestyle
          : toBank && raised === undefined),
    )
    .flatMap((row) => {
      const later = balancesAfter(data.monthlyBalances, row.date).length > 0;
      const months = later ? monthsToRaise(withoutReceipt(data, row.id), row) : [];
      // With a balance typed in since, only one that lacks it is worth a question, while it's
      // recent. Without, the bank leaves it out until someone says it was paid in.
      const ask = later ? months.length > 0 && row.date >= recent : row.toBank === undefined;
      return ask ? [{ ...row, months }] : [];
    })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** The loan once it's settled: added to the bank, or not. */
export function settleLoan({ loan, id, toBank, months }: LoanLeftOut, add: boolean): Loan {
  const settled = add
    ? { toBank: true, ...(months.length > 0 ? { raised: months } : {}) }
    : toBank
      ? { raised: [] }
      : { toBank: false };
  return id === loan.id
    ? { ...loan, ...settled }
    : {
        ...loan,
        changes: loan.changes.map((change) =>
          change.id === id ? { ...change, ...settled } : change,
        ),
      };
}
