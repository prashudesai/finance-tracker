import type { TrackerData } from '../../data/repository';
import { addDays, roundMoney, toDayNumber } from '../calendar';
import { amountAt, upcomingCommitments } from '../recurring';
import { summarizeLoans } from '../summary';
import type { Insight } from './types';

const QUIET_DAYS = 7;

export function quiet(data: TrackerData, today: string): Insight | null {
  const last = [...data.income, ...data.expenses]
    .map((row) => row.date)
    .filter((date) => date <= today)
    .sort()
    .at(-1);
  if (!last) return null;
  const days = toDayNumber(today) - toDayNumber(last);
  if (days < QUIET_DAYS) return null;
  return { id: 'quiet', kind: 'quiet', tone: 'watch', score: 80, days, lastDate: last };
}

export function dueSoon(data: TrackerData, today: string): Insight | null {
  const next = upcomingCommitments(
    {
      rules: data.recurringRules,
      occurrences: data.recurringOccurrences,
      income: data.income,
      expenses: data.expenses,
      loans: data.loans,
    },
    today,
    addDays(today, 7),
  )
    .filter((row) => row.kind !== 'income')
    .sort((a, b) => b.amount - a.amount)[0];
  if (!next) return null;
  return {
    id: `due-${next.ruleId}-${next.date}`,
    kind: 'dueSoon',
    tone: 'neutral',
    score: 70,
    name: next.name,
    amount: next.amount,
    date: next.date,
  };
}

export function commitments(data: TrackerData, today: string): Insight | null {
  const month = today.slice(0, 7);
  const loans = summarizeLoans(data, today);
  let total = 0;
  let count = 0;
  let emis = 0;
  for (const rule of data.recurringRules) {
    if (rule.paused || rule.startMonth > month || (rule.endMonth && rule.endMonth < month))
      continue;
    if (rule.kind === 'income') continue;
    if (rule.kind === 'emi') {
      const ledger = loans.find((loan) => loan.id === rule.loanId)?.ledger;
      if (!ledger || ledger.remaining <= 0) continue;
      total += ledger.emi;
      emis++;
    } else {
      total += amountAt(rule, month) ?? 0;
    }
    count++;
  }
  if (count < 2) return null;
  return {
    id: 'commitments',
    kind: 'commitments',
    tone: 'neutral',
    score: 25,
    total: roundMoney(total),
    count,
    emis,
  };
}
