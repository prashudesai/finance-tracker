import type { TrackerData } from '../data/repository';
import { previousMonth } from './calendar';
import {
  incomeMix,
  incomeYoY,
  per100,
  salaryRaise,
  steadiness,
  topEarner,
} from './insights/income';
import { debtFree, emiLoad, prepay } from './insights/loans';
import { commitments, dueSoon, quiet } from './insights/reminders';
import {
  cushion,
  goalBehind,
  goalEta,
  goalReached,
  leftoverToRetirement,
  savings,
  savingsRange,
  streak,
} from './insights/saving';
import {
  biggest,
  category,
  dailyPace,
  memberSpend,
  monthSoFar,
  noSpendDays,
  subscriptions,
  weekend,
} from './insights/spending';
import type { Insight } from './insights/types';
import {
  allocation,
  milestone,
  mixTips,
  netWorthChange,
  pmsGain,
  ppfRoom,
  staleValues,
} from './insights/wealth';

/** Every insight that applies today, most useful first. */
export function insights(data: TrackerData, today: string): Insight[] {
  const lastMonth = previousMonth(today.slice(0, 7));
  return [
    milestone(data, today),
    quiet(data, today),
    dueSoon(data, today),
    category(data, lastMonth),
    savings(data, lastMonth),
    emiLoad(data, today),
    prepay(data, today),
    netWorthChange(data, lastMonth, today),
    allocation(data, today),
    commitments(data, today),
    weekend(data, today),
    biggest(data, lastMonth),
    pmsGain(data, today),
    goalBehind(data, today),
    goalReached(data, today),
    goalEta(data, today),
    incomeMix(data, today),
    salaryRaise(data, today),
    incomeYoY(data, today),
    topEarner(data, today),
    steadiness(data, today),
    per100(data, today),
    ...monthSoFar(data, today),
    cushion(data, today),
    subscriptions(data, today),
    staleValues(data, today),
    savingsRange(data, today),
    memberSpend(data, lastMonth),
    ppfRoom(data, today),
    streak(data, today),
    debtFree(data, today),
    dailyPace(data, today),
    noSpendDays(data, lastMonth),
    leftoverToRetirement(data, today),
    ...mixTips(data, today),
  ]
    .filter((insight): insight is Insight => insight !== null)
    .sort((a, b) => b.score - a.score);
}

/** How many insights each day brings. */
export const DAILY_INSIGHTS = 10;

/** A number from 0 to 1 that's always the same for the same text, so a day's mix holds. */
function dayHash(text: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return (hash + 0.5) / 2 ** 32;
}

/**
 * Today's insights: anything that needs acting on, and the most pressing portfolio tip, first,
 * then a draw from the rest that favours the more useful ones but gives every one its turn.
 * The same all day, on every device, and different tomorrow.
 */
export function dailyInsights(all: Insight[], today: string, count = DAILY_INSIGHTS) {
  const urgent = all.filter(
    (insight) => insight.daily === true || (insight.tone === 'watch' && insight.score >= 60),
  );
  const first = urgent.slice(0, count);
  const drawn = all
    .filter((insight) => !first.includes(insight))
    // Weighted sampling: the smallest keys win, and a higher score makes a smaller key likelier.
    .map((insight) => ({
      insight,
      key: -Math.log(dayHash(`${today}|${insight.id}`)) / (insight.score + 10),
    }))
    .sort((a, b) => a.key - b.key)
    .slice(0, count - first.length)
    .map(({ insight }) => insight)
    .sort((a, b) => b.score - a.score);
  return [...first, ...drawn];
}
