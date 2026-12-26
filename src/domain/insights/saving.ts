import type { TrackerData } from '../../data/repository';
import { financialYearStart, roundMoney } from '../calendar';
import { monthTotals } from '../cashflow';
import {
  goalInputs,
  goalPlan,
  monthlyAverages,
  monthsUntil,
  planGoal,
  plannerGoalId,
  portfolioInputs,
} from '../goals';
import { whereIncomeGoes } from '../income';
import { complete, savingsRate } from './shared';
import type { Insight, InsightTone } from './types';

export function savings(data: TrackerData, month: string): Insight | null {
  const totals = monthTotals(data);
  const current = totals.get(month);
  const rate = current ? savingsRate(current) : null;
  if (!current || rate === null) return null;
  const fy = financialYearStart(month);
  const earlier = [...totals]
    .filter(([key]) => key < month && financialYearStart(key) === fy)
    .map(([, value]) => savingsRate(value))
    .filter((value): value is number => value !== null);
  const averageRate = earlier.length ? earlier.reduce((a, b) => a + b, 0) / earlier.length : null;
  const best = earlier.length >= 2 && earlier.every((value) => rate > value);
  const tone: InsightTone = rate < 0 ? 'watch' : rate >= 0.2 || best ? 'good' : 'neutral';
  return {
    id: `savings-${month}`,
    kind: 'savings',
    tone,
    score: best || rate < 0 ? 60 : 40,
    month,
    rate,
    income: current.income,
    expenses: current.expenses,
    averageRate,
    best,
  };
}

const STREAK_RATE = 0.3;

const LEFTOVER_GROWTH = 10;

/** How many months of usual spending the latest bank balance would cover. */
export function cushion(data: TrackerData, today: string): Insight | null {
  const latest = [...data.monthlyBalances]
    .filter((row) => row.month <= today.slice(0, 7))
    .sort((a, b) => b.month.localeCompare(a.month))[0];
  const monthly = monthlyAverages(data, today)?.expenses ?? 0;
  if (!latest || latest.startBalance <= 0 || monthly <= 0) return null;
  const months = latest.startBalance / monthly;
  const tone: InsightTone = months < 1 ? 'watch' : months > 12 ? 'neutral' : 'good';
  return {
    id: `cushion-${latest.month}`,
    kind: 'cushion',
    tone,
    score: months < 1 ? 58 : months > 12 ? 44 : 28,
    balance: latest.startBalance,
    monthly: roundMoney(monthly),
    months,
    asOf: latest.month,
  };
}

/** This financial year's best and worst months for keeping income. */
export function savingsRange(data: TrackerData, today: string): Insight | null {
  const fy = financialYearStart(today);
  const months = complete(data, today)
    .filter(([month]) => financialYearStart(month) === fy)
    .map(([month, totals]) => ({ month, rate: savingsRate(totals) ?? 0 }));
  if (months.length < 3) return null;
  const ordered = [...months].sort((a, b) => b.rate - a.rate);
  const best = ordered[0];
  const worst = ordered.at(-1);
  if (!best || !worst || best.rate - worst.rate < 0.05) return null;
  return {
    id: `savingsRange-${fy}-${months.length}`,
    kind: 'savingsRange',
    tone: 'neutral',
    score: 22,
    best,
    worst,
    months: months.length,
  };
}

/** Complete months in a row keeping at least 30% of income, back from last month. */
export function streak(data: TrackerData, today: string): Insight | null {
  const months = complete(data, today).reverse();
  let count = 0;
  for (const [, totals] of months) {
    if ((savingsRate(totals) ?? 0) < STREAK_RATE) break;
    count += 1;
  }
  const since = months[count - 1]?.[0];
  const latest = months[0]?.[1];
  if (count < 3 || !since || !latest) return null;
  return {
    id: `streak-${count}`,
    kind: 'streak',
    tone: 'good',
    score: 38,
    months: count,
    since,
    threshold: STREAK_RATE,
    latest: savingsRate(latest) ?? 0,
  };
}

/** What the money left in the bank each month would grow to by retirement, invested. */
export function leftoverToRetirement(data: TrackerData, today: string): Insight | null {
  const retireDate = data.settings[0]?.retirement?.retireDate;
  if (!retireDate || retireDate <= today) return null;
  const goes = whereIncomeGoes(data, financialYearStart(today), today);
  if (goes.months < 2) return null;
  const perMonth = goes.left / goes.months;
  if (perMonth < 1_000) return null;
  const months = monthsUntil(today, retireDate);
  const rate = Math.pow(1 + LEFTOVER_GROWTH / 100, 1 / 12) - 1;
  const value = perMonth * ((Math.pow(1 + rate, months) - 1) / rate);
  return {
    id: `leftover-${today.slice(0, 7)}`,
    kind: 'leftoverToRetirement',
    tone: 'neutral',
    score: 31,
    perMonth: roundMoney(perMonth),
    months,
    value: roundMoney(value),
    retireDate,
    growth: LEFTOVER_GROWTH,
  };
}

/** Goals judged by their own target, not by the retirement planner. */
function ownGoals(data: TrackerData) {
  const led = plannerGoalId(data);
  return data.goals.filter((goal) => goal.id !== led);
}

/** The goal furthest behind, with the monthly amount that would put it back on track. */
export function goalBehind(data: TrackerData, today: string): Insight | null {
  const behind = ownGoals(data)
    .map((goal) => ({ goal, plan: goalPlan(goal, data, today) }))
    .filter(
      ({ goal, plan }) =>
        goal.targetDate !== undefined &&
        plan.status === 'behind' &&
        plan.extraMonthly !== null &&
        plan.needed > 0,
    )
    .sort((a, b) => a.plan.projected / a.plan.needed - b.plan.projected / b.plan.needed)[0];
  if (!behind) return null;
  return {
    id: `goalBehind-${behind.goal.id}`,
    kind: 'goalBehind',
    tone: 'watch',
    score: 72,
    goalId: behind.goal.id,
    name: behind.goal.name,
    extra: behind.plan.extraMonthly ?? 0,
    needed: behind.plan.needed,
    projected: behind.plan.projected,
    date: behind.goal.targetDate ?? today,
  };
}

/** When a portfolio target is reached at today's pace: saving each month, plus growth. */
export function goalEta(data: TrackerData, today: string): Insight | null {
  const goal = data.goals.find((row) => row.kind === 'portfolio');
  if (!goal) return null;
  const plan = goalPlan(goal, data, today);
  const funds = portfolioInputs(goal, data, today);
  if (plan.status === 'reached' || !funds.averages) return null;
  return {
    id: `goalEta-${goal.id}`,
    kind: 'goalEta',
    tone: plan.reachedBy ? 'good' : 'watch',
    score: 76,
    goalId: goal.id,
    name: goal.name,
    measure: goal.measure ?? 'netWorth',
    current: plan.saved,
    target: goal.target,
    reachedBy: plan.reachedBy,
    months: plan.reachedBy ? monthsUntil(today, `${plan.reachedBy}-01`) : null,
    income: funds.averages.income,
    expenses: funds.averages.expenses,
    invested: funds.monthly,
    leftover: funds.uninvested,
    fasterBy:
      funds.uninvested > 0
        ? planGoal(
            { ...goalInputs(goal, data, today), monthly: funds.monthly + funds.uninvested },
            today,
          ).reachedBy
        : null,
    principal: funds.principal,
    expectedReturn: plan.expectedReturn,
    basedOn: funds.averages.months,
    since: funds.since ?? funds.averages.since,
  };
}

export function goalReached(data: TrackerData, today: string): Insight | null {
  const reached = ownGoals(data)
    .map((goal) => ({ goal, plan: goalPlan(goal, data, today) }))
    .find(({ plan }) => plan.status === 'reached');
  if (!reached) return null;
  return {
    id: `goalReached-${reached.goal.id}`,
    kind: 'goalReached',
    tone: 'good',
    score: 88,
    goalId: reached.goal.id,
    name: reached.goal.name,
    saved: reached.plan.saved,
    needed: reached.plan.needed,
  };
}
