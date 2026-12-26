import type { Loan } from '../../schema/records';
import { monthlyAnniversary, roundMoney, toDayNumber } from '../calendar';

interface RepaymentSchedule {
  /** Whole instalments left. Null when the EMI does not cover the interest. */
  count: number | null;
  months: number;
  final: number;
}

export function estimateSchedule(
  balance: number,
  emi: number,
  annualRate: number,
): RepaymentSchedule {
  const rate = annualRate / 1200;
  if (balance <= 0) return { count: 0, months: 0, final: 0 };
  if (emi <= 0 || emi <= balance * rate) return { count: null, months: 0, final: 0 };
  const months =
    rate === 0 ? balance / emi : -Math.log1p((-balance * rate) / emi) / Math.log1p(rate);
  const count = Math.max(1, Math.ceil(months - 1e-9));
  const before =
    rate === 0
      ? balance - emi * (count - 1)
      : balance * Math.pow(1 + rate, count - 1) -
        (emi * Math.expm1((count - 1) * Math.log1p(rate))) / rate;
  return { count, months, final: Math.min(emi, Math.max(0, before * (1 + rate))) };
}

/** A trivially small final instalment does not count as a month of tenure. */
export function remainingTerm(schedule: RepaymentSchedule, emi: number) {
  const { count, final } = schedule;
  return count !== null && count > 1 && final < emi * 0.01 ? count - 1 : count;
}

export function emiFor(balance: number, annualRate: number, months: number, roundUp = false) {
  const rate = annualRate / 1200;
  const exact =
    rate === 0 ? balance / months : (balance * rate) / -Math.expm1(-months * Math.log1p(rate));
  return roundUp ? Math.ceil(exact - 1e-9) : Math.round(exact);
}

/** The EMI that clears a balance over a tenure, for the loan form. */
export const suggestedEmi = (principal: number, annualRate: number, months: number) =>
  emiFor(principal, annualRate, months);

export function estimateExtraFirstEmiInterest(loan: Loan) {
  if (loan.dailyInterestBasis || !loan.firstEmiDate) return 0;
  const anniversary = monthlyAnniversary(loan.date);
  if (loan.firstEmiDate <= anniversary) return 0;
  const days = toDayNumber(loan.firstEmiDate) - toDayNumber(anniversary);
  return roundMoney((loan.principal * loan.openingRate * days) / 36500);
}
