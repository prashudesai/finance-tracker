import type { Loan, LoanChange } from '../schema/records';
import {
  fromDayNumber,
  isValidDate,
  monthlyAnniversary,
  roundMoney,
  toDayNumber,
} from './calendar';
import { emiFor, estimateSchedule, remainingTerm } from './loan/schedule';
import {
  type InterestCapitalization,
  isLoanFailure,
  type LoanFailure,
  type LoanHistoryEntry,
  type LoanLedger,
  type LoanPayment,
  type PaymentSplit,
} from './loan/types';
import { validateLoan } from './loan/validate';

type TimelineEvent =
  | { kind: 'change'; date: string; id: string; priority: number; change: LoanChange }
  | { kind: 'payment'; date: string; id: string; priority: number; payment: LoanPayment };

/** Same-day order: terms change first, then part payments, then EMIs. */
export function timeline(changes: LoanChange[], payments: LoanPayment[]) {
  const events: TimelineEvent[] = [
    ...changes.map((change): TimelineEvent => ({
      kind: 'change',
      date: change.date,
      id: change.id,
      priority: 0,
      change,
    })),
    ...payments.map((payment): TimelineEvent => ({
      kind: 'payment',
      date: payment.date,
      id: payment.id,
      priority: payment.repaymentType === 'part-payment' ? 1 : 2,
      payment,
    })),
  ];
  return events.sort(
    (a, b) => a.date.localeCompare(b.date) || a.priority - b.priority || a.id.localeCompare(b.id),
  );
}

export const totalPrincipal = (loan: Loan) =>
  loan.changes.reduce(
    (sum, change) => (change.type === 'topup' ? sum + (change.amount ?? 0) : sum),
    loan.principal,
  );

const openingBalance = (loan: Loan) => loan.principal - (loan.principalPaidBeforeTracking ?? 0);

/** Interest accrues daily and is added to the balance at each month end. */
function rebuildDaily(
  loan: Loan,
  payments: LoanPayment[],
  asOf: string,
  quoteId: string | undefined,
): LoanLedger {
  let balance = openingBalance(loan);
  let rate = loan.openingRate;
  let emi = loan.openingEmi;
  let accrued = 0;
  let totalInterest = loan.interestPaidBeforeTracking ?? 0;
  let quoteAmount: number | undefined;
  const splits: PaymentSplit[] = [];
  const history: LoanHistoryEntry[] = [];
  const capitalizations: InterestCapitalization[] = [];
  const events = timeline(
    loan.changes.filter((change) => change.date <= asOf),
    payments.filter((payment) => payment.date <= asOf),
  );
  let next = 0;

  for (let day = toDayNumber(loan.date); day <= toDayNumber(asOf); day++) {
    const date = fromDayNumber(day);
    for (let event = events[next]; event?.date === date; event = events[++next]) {
      if (event.kind === 'change') {
        const { change } = event;
        const before = { beforeBalance: balance, beforeRate: rate, beforeEmi: emi };
        if (change.type === 'topup') balance += change.amount ?? 0;
        if (change.rate !== undefined) rate = change.rate;
        if (change.repaymentChoice === 'manual') emi = change.emi ?? emi;
        history.push({ id: change.id, balance, rate, emi, ...before });
        continue;
      }
      const { payment } = event;
      const amount = quoteId === payment.id ? roundMoney(Math.min(emi, balance)) : payment.amount;
      if (!Number.isFinite(amount) || amount <= 0 || amount > balance + 0.01) {
        throw new Error('Invalid payment for daily-balance loan.');
      }
      if (
        payment.repaymentType !== 'part-payment' &&
        loan.firstEmiDate &&
        date < loan.firstEmiDate
      ) {
        throw new Error('Monthly EMI cannot precede first EMI date.');
      }
      balance = Math.max(0, balance - amount);
      splits.push({ id: payment.id, principalPaid: roundMoney(amount), interestPaid: 0 });
      if (quoteId === payment.id) quoteAmount = roundMoney(amount);
    }
    accrued += (balance * rate) / 36500;
    const isMonthEnd = fromDayNumber(day + 1).endsWith('-01');
    if (isMonthEnd && accrued) {
      const credit = roundMoney(accrued);
      balance = roundMoney(balance + credit);
      totalInterest = roundMoney(totalInterest + credit);
      capitalizations.push({ date, amount: credit });
      accrued = 0;
    }
  }

  return {
    remaining: roundMoney(balance),
    interestPaid: roundMoney(totalInterest),
    accruedInterest: roundMoney(accrued),
    rate,
    emi,
    payments: splits,
    history,
    totalPrincipal: totalPrincipal(loan),
    interestCapitalizations: capitalizations,
    ...(quoteAmount === undefined ? {} : { quoteAmount }),
  };
}

function rebuildMonthly(
  loan: Loan,
  payments: LoanPayment[],
  quoteId: string | undefined,
): LoanLedger {
  let balance = openingBalance(loan);
  let rate = loan.openingRate;
  let emi = loan.openingEmi;
  if (!Number.isFinite(balance) || balance < 0)
    throw new Error('Invalid loan opening balance or rate.');

  let totalInterest = loan.interestPaidBeforeTracking ?? 0;
  let lastDate = loan.date;
  let cycleOpening = balance;
  let adjustments: { date: string; delta: number }[] = [];
  let firstMonthly = true;
  let quoteAmount: number | undefined;
  const splits: PaymentSplit[] = [];
  const history: LoanHistoryEntry[] = [];
  const anniversary = monthlyAnniversary(loan.date);

  /** Principal × days across the cycle, counting mid-cycle top-ups and part payments. */
  const principalDays = (date: string, interval: number) =>
    adjustments.reduce(
      (sum, item) => sum + item.delta * Math.max(0, toDayNumber(date) - toDayNumber(item.date)),
      cycleOpening * interval,
    );

  for (const event of timeline(loan.changes, payments)) {
    if (!isValidDate(event.date) || event.date < loan.date) {
      throw new Error('A repayment or change date cannot precede the loan start date.');
    }

    if (event.kind === 'change') {
      const { change } = event;
      const before = { beforeBalance: balance, beforeRate: rate, beforeEmi: emi };
      const oldSchedule = estimateSchedule(balance, emi, rate);
      const oldTerm = remainingTerm(oldSchedule, emi);
      if (change.type === 'topup') {
        const amount = change.amount ?? 0;
        balance = roundMoney(balance + amount);
        if (!Number.isFinite(balance))
          throw new Error('Top-up exceeds the supported loan balance.');
        adjustments.push({ date: change.date, delta: amount });
      }
      if (change.rate !== undefined) rate = change.rate;
      if (change.repaymentChoice === 'tenure') {
        if (!oldTerm) {
          throw new Error(
            'The existing remaining tenure cannot be estimated. Choose bank-confirmed EMI instead.',
          );
        }
        emi = balance > 0 ? emiFor(balance, rate, oldSchedule.months, true) : 0;
        if (balance > 0 && emi <= (balance * rate) / 1200) {
          emi = Math.floor((balance * rate) / 1200) + 1;
        }
      } else if (change.repaymentChoice !== 'emi' && change.emi !== undefined) {
        emi = Math.round(change.emi);
      }
      if (
        change.repaymentChoice &&
        balance > 0 &&
        (!Number.isFinite(emi) || emi <= (balance * rate) / 1200)
      ) {
        throw new Error(
          'The selected EMI does not cover the revised interest. Keep remaining tenure or enter a higher bank-confirmed EMI.',
        );
      }
      history.push({
        id: change.id,
        balance: roundMoney(balance),
        rate,
        emi,
        ...before,
        oldTerm,
        newTerm: estimateSchedule(balance, emi, rate).count,
        repaymentChoice: change.repaymentChoice,
      });
      continue;
    }

    const { payment } = event;
    let { amount } = payment;
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Every repayment must have a positive amount.');
    }

    if (payment.repaymentType === 'part-payment') {
      if (amount > balance + 0.01) {
        throw new Error('Part payment exceeds the outstanding principal on that date.');
      }
      const term = remainingTerm(estimateSchedule(balance, emi, rate), emi);
      const reduce = payment.partPaymentAction === 'reduce';
      if (reduce && !term)
        throw new Error('Enter an EMI that covers interest before reducing the EMI.');
      const applied = Math.min(amount, balance);
      if (reduce) emi = balance <= applied ? 0 : emiFor(balance - applied, rate, term ?? 0);
      adjustments.push({ date: payment.date, delta: -applied });
      balance = roundMoney(Math.max(0, balance - applied));
      splits.push({ id: payment.id, principalPaid: roundMoney(applied), interestPaid: 0 });
      continue;
    }

    if (loan.firstEmiDate && payment.date < loan.firstEmiDate) {
      throw new Error('Monthly EMI cannot precede the bank-confirmed first EMI date.');
    }
    const extra = firstMonthly ? (loan.firstEmiExtraInterest ?? 0) : 0;
    const interval = Math.max(0, toDayNumber(payment.date) - toDayNumber(lastDate));
    let interest: number;
    if (payment.interestOverride === true) {
      interest = payment.interestPaid ?? Number.NaN;
      if (!Number.isFinite(interest) || interest < 0) {
        throw new Error('Invalid statement interest correction.');
      }
    } else if (
      firstMonthly &&
      loan.firstEmiInterestMethod === 'short-actual365' &&
      payment.date < anniversary
    ) {
      interest = Math.round((Math.max(0, principalDays(payment.date, interval)) * rate) / 36500);
    } else if (adjustments.length > 0 && interval > 0) {
      const averageBalance = Math.max(0, principalDays(payment.date, interval) / interval);
      interest = Math.round((averageBalance * rate) / 1200);
    } else {
      interest = Math.round((balance * rate) / 1200);
    }
    if (payment.interestOverride !== true) interest = roundMoney(interest + extra);
    if (quoteId === payment.id) {
      amount = roundMoney(Math.min(emi + extra, balance + interest));
      quoteAmount = amount;
    }
    firstMonthly = false;

    const principal = amount - interest;
    if (principal <= 0) throw new Error(`Monthly EMI does not cover interest (${interest}).`);
    if (principal > balance + 0.01) {
      throw new Error('EMI principal exceeds the outstanding balance on that date.');
    }
    const applied = Math.min(principal, balance);
    splits.push({
      id: payment.id,
      principalPaid: roundMoney(applied),
      interestPaid: roundMoney(interest),
    });
    balance = roundMoney(Math.max(0, balance - applied));
    totalInterest += interest;
    lastDate = payment.date;
    cycleOpening = balance;
    adjustments = [];
  }

  return {
    remaining: roundMoney(balance),
    interestPaid: roundMoney(totalInterest),
    accruedInterest: 0,
    rate,
    emi,
    payments: splits,
    history,
    totalPrincipal: totalPrincipal(loan),
    interestCapitalizations: [],
    ...(quoteAmount === undefined ? {} : { quoteAmount }),
  };
}

/** Replays a loan from its opening terms. `asOf` is required for daily-interest loans. */
export function rebuildLoan(
  loan: Loan,
  payments: LoanPayment[],
  options: { asOf?: string; quoteId?: string } = {},
): LoanLedger | LoanFailure {
  try {
    validateLoan(loan);
    if (!loan.dailyInterestBasis) return rebuildMonthly(loan, payments, options.quoteId);
    if (!isValidDate(options.asOf)) {
      throw new Error('A valid as-of date is required for daily-interest calculations.');
    }
    return rebuildDaily(loan, payments, options.asOf, options.quoteId);
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

export type PaymentQuote =
  { paidOff: true; amount: 0 } | { paidOff?: false; amount: number; rate: number; emi: number };

/** The EMI due on `date`, given everything recorded up to that date. */
export function quotePayment(
  loan: Loan,
  payments: LoanPayment[],
  date: string,
): PaymentQuote | LoanFailure {
  const dated = { ...loan, changes: loan.changes.filter((change) => change.date <= date) };
  const prior = payments.filter((payment) => payment.date <= date);
  const before = rebuildLoan(dated, prior, { asOf: date });
  if (isLoanFailure(before)) return before;
  if (before.remaining <= 0) return { paidOff: true, amount: 0 };
  let id = 'recurring_quote';
  while (prior.some((payment) => payment.id === id)) id += '_';
  const quote: LoanPayment = { id, date, amount: 1, repaymentType: 'emi' };
  const result = rebuildLoan(dated, [...prior, quote], { asOf: date, quoteId: id });
  if (isLoanFailure(result)) return result;
  return { amount: result.quoteAmount ?? 0, rate: before.rate, emi: before.emi };
}

/** Outstanding principal immediately after each payment. */
export function paymentBalances(loan: Loan, payments: LoanPayment[], asOf?: string) {
  const result = rebuildLoan(loan, payments, asOf === undefined ? {} : { asOf });
  if (isLoanFailure(result)) return result;
  const splits = new Map(result.payments.map((split) => [split.id, split]));
  const balances = new Map<string, number>();
  let balance = openingBalance(loan);
  for (const event of timeline(loan.changes, payments)) {
    if (event.kind === 'change') {
      if (event.change.type === 'topup') balance = roundMoney(balance + (event.change.amount ?? 0));
      continue;
    }
    const split = splits.get(event.id);
    if (!split) continue;
    balance = roundMoney(Math.max(0, balance - split.principalPaid));
    balances.set(event.id, balance);
  }
  return { balances, remaining: result.remaining };
}
