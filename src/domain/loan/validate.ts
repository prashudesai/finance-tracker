import type { Loan } from '../../schema/records';
import { isValidDate } from '../calendar';

export function validateLoan(loan: Loan) {
  if (loan.firstEmiDate !== undefined) {
    if (loan.firstEmiDate <= loan.date) {
      throw new Error('First EMI date must be after the loan start date.');
    }
    if (loan.emiDueDay !== undefined) {
      const [year = 0, month = 0] = loan.firstEmiDate.split('-').map(Number);
      const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
      if (Number(loan.firstEmiDate.slice(-2)) !== Math.min(loan.emiDueDay, last)) {
        throw new Error(
          'First EMI date must match the monthly EMI day (clamped in shorter months).',
        );
      }
    }
  }
  if ((loan.firstEmiExtraInterest ?? 0) > 0 && !loan.firstEmiDate) {
    throw new Error('Enter the first EMI date when extra interest is added.');
  }
  const ids = new Set<string>();
  const termDates = new Set<string>();
  for (const change of loan.changes) {
    if (ids.has(change.id)) throw new Error('Invalid or duplicate loan change.');
    ids.add(change.id);
    if (!isValidDate(change.date) || change.date < loan.date) {
      throw new Error('A loan change date cannot precede the loan start date.');
    }
    const { type, amount, rate, emi, repaymentChoice } = change;
    if (type === 'topup' && (amount === undefined || amount <= 0)) {
      throw new Error('Top-up amount must be greater than zero.');
    }
    if (type === 'rate' && (rate === undefined || rate < 0)) {
      throw new Error('Enter a valid new interest rate.');
    }
    if (
      type === 'emi' &&
      (rate !== undefined ||
        amount !== undefined ||
        repaymentChoice !== 'manual' ||
        emi === undefined ||
        emi <= 0)
    ) {
      throw new Error(
        'A revised EMI must contain a positive regular EMI without changing rate or principal.',
      );
    }
    if (type === 'rate' && amount !== undefined)
      throw new Error('Rate changes cannot add principal.');
    if ((repaymentChoice === 'tenure' || repaymentChoice === 'emi') && emi !== undefined) {
      throw new Error('Automatic repayment choices cannot contain a manual EMI.');
    }
    if (repaymentChoice === 'manual' && (emi === undefined || emi <= 0)) {
      throw new Error('Enter the bank-confirmed EMI.');
    }
    if (rate !== undefined || emi !== undefined || repaymentChoice !== undefined) {
      if (termDates.has(change.date)) {
        throw new Error(
          'Only one rate/EMI change is allowed on the same date. Combine the revised terms in one entry.',
        );
      }
      termDates.add(change.date);
    }
  }
}
