import type { Loan, LoanChange } from '../../schema/records';
import { isValidDate, roundMoney } from '../calendar';
import { rebuildLoan, timeline } from '../loan';
import { isLoanFailure, type LoanFailure, type LoanPayment } from './types';

export interface StatementRow {
  date: string;
  type: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
}

export interface DailyStatement {
  rows: StatementRow[];
  remaining: number;
  interestPaid: number;
  accruedInterest: number;
  asOfDate: string;
}

const withNotes = (description: string, notes?: string) =>
  notes ? `${description} · ${notes}` : description;

function describeChange(change: LoanChange) {
  if (change.type === 'topup') {
    return {
      type: 'Loan top-up',
      description: change.notes || 'Additional principal',
      credit: change.amount ?? 0,
    };
  }
  if (change.type === 'rate') {
    return {
      type: 'Rate change',
      description: withNotes(`Annual interest rate changed to ${change.rate}%`, change.notes),
      credit: 0,
    };
  }
  return {
    type: 'EMI revision',
    description: withNotes('Regular EMI changed', change.notes),
    credit: 0,
  };
}

export function dailyStatement(
  loan: Loan,
  payments: LoanPayment[],
  asOf: string,
): DailyStatement | LoanFailure {
  if (!isValidDate(asOf))
    return { error: 'A valid as-of date is required for a daily-interest statement.' };
  const dated = { ...loan, changes: loan.changes.filter((change) => change.date <= asOf) };
  const prior = payments.filter((payment) => payment.date <= asOf);
  const result = rebuildLoan(dated, prior, { asOf });
  if (isLoanFailure(result)) return result;

  type Entry = Omit<StatementRow, 'balance'> & { priority: number; id: string };
  const entries: Entry[] = [
    {
      date: loan.date,
      priority: -1,
      id: 'opening',
      type: 'Disbursement',
      description: 'Original loan amount',
      debit: 0,
      credit: loan.principal,
    },
    ...timeline(dated.changes, prior).map((event): Entry => {
      const { date, priority, id } = event;
      if (event.kind === 'change')
        return { date, priority, id, debit: 0, ...describeChange(event.change) };
      const { payment } = event;
      const isPart = payment.repaymentType === 'part-payment';
      return {
        date,
        priority,
        id,
        type: isPart ? 'Part payment' : 'EMI payment',
        description: withNotes(isPart ? 'Extra principal repayment' : 'Monthly EMI', payment.notes),
        debit: payment.amount,
        credit: 0,
      };
    }),
    ...result.interestCapitalizations.map((item): Entry => ({
      date: item.date,
      priority: 3,
      id: `interest-${item.date}`,
      type: 'Interest capitalization',
      description: 'Month-end interest added',
      debit: 0,
      credit: item.amount,
    })),
  ];
  entries.sort(
    (a, b) => a.date.localeCompare(b.date) || a.priority - b.priority || a.id.localeCompare(b.id),
  );

  let balance = 0;
  const rows = entries.map(({ date, type, description, debit, credit }) => {
    balance = roundMoney(balance + credit - debit);
    return {
      date,
      type,
      description,
      debit: roundMoney(debit),
      credit: roundMoney(credit),
      balance,
    };
  });
  return {
    rows,
    remaining: result.remaining,
    interestPaid: result.interestPaid,
    accruedInterest: result.accruedInterest,
    asOfDate: asOf,
  };
}
