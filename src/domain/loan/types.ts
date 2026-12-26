import type { Expense, LoanChange } from '../../schema/records';

export type LoanPayment = Pick<
  Expense,
  | 'id'
  | 'date'
  | 'amount'
  | 'notes'
  | 'repaymentType'
  | 'partPaymentAction'
  | 'interestOverride'
  | 'interestPaid'
>;

export interface PaymentSplit {
  id: string;
  principalPaid: number;
  interestPaid: number;
}

export interface LoanHistoryEntry {
  id: string;
  balance: number;
  rate: number;
  emi: number;
  beforeBalance: number;
  beforeRate: number;
  beforeEmi: number;
  oldTerm?: number | null;
  newTerm?: number | null;
  repaymentChoice?: LoanChange['repaymentChoice'];
}

export interface InterestCapitalization {
  date: string;
  amount: number;
}

export interface LoanLedger {
  remaining: number;
  interestPaid: number;
  accruedInterest: number;
  rate: number;
  emi: number;
  payments: PaymentSplit[];
  history: LoanHistoryEntry[];
  totalPrincipal: number;
  interestCapitalizations: InterestCapitalization[];
  quoteAmount?: number;
}

export interface LoanFailure {
  error: string;
}

export const isLoanFailure = (result: object): result is LoanFailure => 'error' in result;
