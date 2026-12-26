import type { TrackerData } from '../../data/repository';
import { addMonths, roundMoney } from '../calendar';
import { estimateSchedule } from '../loan/schedule';
import { summarizeLoans } from '../summary';
import { usualIncome } from './income';
import type { Insight, InsightTone } from './types';

const PREPAY = 1_00_000;

export function emiLoad(data: TrackerData, today: string): Insight | null {
  const emi = summarizeLoans(data, today)
    .filter((loan) => (loan.ledger?.remaining ?? 0) > 0)
    .reduce((total, loan) => total + (loan.ledger?.emi ?? 0), 0);
  const income = usualIncome(data, today);
  if (emi <= 0 || income <= 0) return null;
  const share = emi / income;
  const tone: InsightTone = share < 0.3 ? 'good' : share < 0.4 ? 'neutral' : 'watch';
  return {
    id: 'emi-load',
    kind: 'emiLoad',
    tone,
    score: tone === 'watch' ? 55 : 30,
    share,
    emi,
    income,
  };
}

/** Everything paid over a schedule, from what's owed now. */
function totalPaid(balance: number, emi: number, rate: number) {
  const { count, final } = estimateSchedule(balance, emi, rate);
  return count === null ? null : { count, paid: emi * Math.max(0, count - 1) + final };
}

export function prepay(data: TrackerData, today: string): Insight | null {
  const loans = summarizeLoans(data, today)
    .map((summary) => ({ summary, loan: data.loans.find((row) => row.id === summary.id) }))
    .filter(
      ({ summary, loan }) =>
        loan && !loan.dailyInterestBasis && summary.ledger && summary.ledger.remaining > 0,
    )
    .sort((a, b) => (b.summary.ledger?.rate ?? 0) - (a.summary.ledger?.rate ?? 0));
  const top = loans[0];
  const ledger = top?.summary.ledger;
  if (!top || !ledger) return null;
  const { remaining, emi, rate } = ledger;
  const extra = remaining >= 2 * PREPAY ? PREPAY : Math.floor(remaining / 2 / 10_000) * 10_000;
  if (extra < 10_000) return null;
  const now = totalPaid(remaining, emi, rate);
  const after = totalPaid(remaining - extra, emi, rate);
  if (!now || !after) return null;
  const interestSaved = roundMoney(now.paid - remaining - (after.paid - (remaining - extra)));
  const emisSaved = now.count - after.count;
  if (interestSaved <= 0 || emisSaved < 1) return null;
  return {
    id: `prepay-${top.summary.id}`,
    kind: 'prepay',
    tone: 'good',
    score: 45,
    loanId: top.summary.id,
    loan: top.summary.type,
    rate,
    extra,
    interestSaved,
    emisSaved,
  };
}

/** When the last loan is paid off at today's EMIs. */
export function debtFree(data: TrackerData, today: string): Insight | null {
  const open = summarizeLoans(data, today).filter((loan) => (loan.ledger?.remaining ?? 0) > 0);
  if (open.length === 0) return null;
  let months = 0;
  for (const { ledger } of open) {
    if (!ledger) return null;
    const count = estimateSchedule(ledger.remaining, ledger.emi, ledger.rate).count;
    if (count === null) return null;
    months = Math.max(months, count);
  }
  return {
    id: `debtFree-${today.slice(0, 7)}`,
    kind: 'debtFree',
    tone: 'good',
    score: 24,
    date: addMonths(`${today.slice(0, 7)}-01`, months),
    months,
    loans: open.length,
    remaining: roundMoney(open.reduce((total, loan) => total + (loan.ledger?.remaining ?? 0), 0)),
  };
}
