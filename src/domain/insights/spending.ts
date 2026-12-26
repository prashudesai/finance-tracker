import type { TrackerData } from '../../data/repository';
import { isEmi } from '../analytics/repayments';
import { monthlyOverview } from '../analytics';
import { trackingStart } from '../analytics/flows';
import { addDays, daysInMonth, previousMonth, roundMoney, toDayNumber } from '../calendar';
import { amountAt } from '../recurring';
import { CATEGORY_MIN_DIFF, everyday, sum, within } from './shared';
import type { Insight } from './types';

const CATEGORY_CHANGE = 0.25;

const WEEKEND_SHARE = 0.4;

const WEEKEND_WINDOW = 90;

const WEEKEND_MIN_ROWS = 10;

/** 0 is Sunday. 1 January 1970 was a Thursday. */
const weekday = (date: string) => (((toDayNumber(date) + 4) % 7) + 7) % 7;

/** The three months before `month` that have any spending at all. */
function priorMonths(data: TrackerData, month: string) {
  const months = new Set(data.expenses.map((row) => row.date.slice(0, 7)));
  const found: string[] = [];
  for (let at = previousMonth(month), tries = 0; found.length < 3 && tries < 12; tries++) {
    if (months.has(at)) found.push(at);
    at = previousMonth(at);
  }
  return found;
}

export function category(data: TrackerData, month: string): Insight | null {
  const prior = priorMonths(data, month);
  if (prior.length < 2) return null;
  const totals = (key: string) => {
    const byCategory = new Map<string, number>();
    for (const row of data.expenses) {
      if (within(row.date, key) && everyday(row)) {
        byCategory.set(row.category, (byCategory.get(row.category) ?? 0) + row.amount);
      }
    }
    return byCategory;
  };
  const now = totals(month);
  const before = prior.map(totals);
  const candidates = [...new Set([...now.keys(), ...before.flatMap((map) => [...map.keys()])])]
    .map((name) => {
      const amount = now.get(name) ?? 0;
      const usual = before.reduce((total, map) => total + (map.get(name) ?? 0), 0) / prior.length;
      return { name, amount, usual, diff: amount - usual };
    })
    .filter(
      ({ usual, diff }) =>
        usual > 0 &&
        Math.abs(diff) >= CATEGORY_MIN_DIFF &&
        Math.abs(diff) / usual >= CATEGORY_CHANGE,
    )
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
  const top = candidates[0];
  if (!top) return null;
  const up = top.diff > 0;
  return {
    id: `category-${month}-${top.name}`,
    kind: 'category',
    tone: up ? 'watch' : 'good',
    score: up ? 65 : 50,
    category: top.name,
    month,
    amount: roundMoney(top.amount),
    usual: roundMoney(top.usual),
  };
}

export function weekend(data: TrackerData, today: string): Insight | null {
  const from = addDays(today, -WEEKEND_WINDOW);
  const rows = data.expenses.filter((row) => row.date > from && row.date <= today && everyday(row));
  if (rows.length < WEEKEND_MIN_ROWS) return null;
  const all = sum(rows);
  const spent = sum(rows.filter((row) => [0, 6].includes(weekday(row.date))));
  const share = all > 0 ? spent / all : 0;
  if (share < WEEKEND_SHARE) return null;
  return {
    id: 'weekend',
    kind: 'weekend',
    tone: 'neutral',
    score: 20,
    share,
    spent: roundMoney(spent),
    days: WEEKEND_WINDOW,
  };
}

export function biggest(data: TrackerData, month: string): Insight | null {
  const top = data.expenses
    .filter((row) => within(row.date, month) && !isEmi(row))
    .sort((a, b) => b.amount - a.amount)[0];
  if (!top) return null;
  return {
    id: `biggest-${top.id}`,
    kind: 'biggest',
    tone: 'neutral',
    score: 10,
    month,
    category: top.subcategory || top.category,
    amount: top.amount,
    date: top.date,
    note: top.notes ?? '',
  };
}

const PACE_WINDOW = 30;

const PACE_CHANGE = 0.1;

const NO_SPEND_MIN = 4;

/** Regular payments set up as schedules, other than EMIs, over a whole year. */
export function subscriptions(data: TrackerData, today: string): Insight | null {
  const month = today.slice(0, 7);
  const rows = data.recurringRules.flatMap((rule) => {
    if (rule.kind !== 'expense' || rule.paused || rule.archived) return [];
    if (rule.startMonth > month || (rule.endMonth && rule.endMonth < month)) return [];
    const amount = amountAt(rule, month) ?? 0;
    return [
      {
        name: rule.name,
        yearly: rule.isAnnual ? amount : amount * 12,
        monthly: rule.isAnnual ? 0 : amount,
      },
    ];
  });
  if (rows.length < 2) return null;
  const biggest = [...rows].sort((a, b) => b.yearly - a.yearly)[0];
  if (!biggest) return null;
  return {
    id: `subscriptions-${month}`,
    kind: 'subscriptions',
    tone: 'neutral',
    score: 26,
    count: rows.length,
    yearly: roundMoney(rows.reduce((total, row) => total + row.yearly, 0)),
    monthly: roundMoney(rows.reduce((total, row) => total + row.monthly, 0)),
    biggest: biggest.name,
    biggestYearly: roundMoney(biggest.yearly),
  };
}

/** Last month's spending by family member, where expenses name one. */
export function memberSpend(data: TrackerData, month: string): Insight | null {
  const rows = data.expenses.filter((row) => within(row.date, month));
  if (!rows.some((row) => row.member)) return null;
  const byMember = new Map<string, number>();
  for (const row of rows) {
    const who = row.member || 'Household';
    byMember.set(who, (byMember.get(who) ?? 0) + row.amount);
  }
  if (byMember.size < 2) return null;
  return {
    id: `members-${month}`,
    kind: 'memberSpend',
    tone: 'neutral',
    score: 20,
    month,
    total: roundMoney(sum(rows)),
    rows: [...byMember]
      .map(([member, amount]) => ({ member, amount: roundMoney(amount) }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 4),
  };
}

/** Everyday spending a day over the last 30 days, against the 30 before. */
export function dailyPace(data: TrackerData, today: string): Insight | null {
  const since = trackingStart(data);
  const start = addDays(today, -PACE_WINDOW * 2 + 1);
  if (!since || `${since}-01` > start) return null;
  const middle = addDays(today, -PACE_WINDOW);
  const recent = data.expenses.filter(
    (row) => everyday(row) && row.date > middle && row.date <= today,
  );
  const before = data.expenses.filter(
    (row) => everyday(row) && row.date >= start && row.date <= middle,
  );
  const perDay = sum(recent) / PACE_WINDOW;
  const earlier = sum(before) / PACE_WINDOW;
  if (perDay <= 0 || earlier <= 0) return null;
  const change = perDay / earlier - 1;
  if (Math.abs(change) < PACE_CHANGE) return null;
  return {
    id: `pace-${today}`,
    kind: 'dailyPace',
    tone: change > 0 ? 'watch' : 'good',
    score: change > 0 ? 42 : 36,
    perDay: roundMoney(perDay),
    before: roundMoney(earlier),
    change,
    days: PACE_WINDOW,
  };
}

/** Days last month with no everyday spending, once that month was being recorded. */
export function noSpendDays(data: TrackerData, month: string): Insight | null {
  const rows = data.expenses.filter((row) => within(row.date, month) && everyday(row));
  if (rows.length < 10) return null;
  const spent = new Set(rows.map((row) => row.date));
  const ofDays = daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7)));
  const days = ofDays - spent.size;
  if (days < NO_SPEND_MIN) return null;
  return {
    id: `noSpend-${month}`,
    kind: 'noSpendDays',
    tone: 'good',
    score: 14,
    month,
    days,
    ofDays,
  };
}

/** This month so far: what went into investments, and loan principal paid off. */
export function monthSoFar(data: TrackerData, today: string): Insight[] {
  const month = today.slice(0, 7);
  const overview = monthlyOverview(data, month, today);
  const found: Insight[] = [];
  if (overview.savings > 0) {
    found.push({
      id: `invested-${month}`,
      kind: 'invested',
      tone: 'good',
      score: 32,
      month,
      amount: roundMoney(overview.savings),
    });
  }
  if (overview.principalRepaid > 0) {
    found.push({
      id: `principal-${month}`,
      kind: 'principal',
      tone: 'good',
      score: 33,
      month,
      amount: roundMoney(overview.principalRepaid),
    });
  }
  return found;
}
