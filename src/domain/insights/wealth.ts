import type { TrackerData } from '../../data/repository';
import { isMarket } from '../analytics/positions';
import { netWorthHistory } from '../analytics/netWorth';
import { pmsGainChange } from '../analytics';
import { addDays, financialYearRange, financialYearStart, roundMoney } from '../calendar';
import { monthsUntil } from '../goals';
import { holdingPosition, holdingValue, latestValuation } from '../holdings';
import { reviewMix, type Tip } from '../portfolioMix';
import { sum } from './shared';
import type { Insight, InsightTone } from './types';

const MILESTONES = [
  1_00_000, 5_00_000, 10_00_000, 25_00_000, 50_00_000, 75_00_000, 1_00_00_000, 2_00_00_000,
  5_00_00_000, 10_00_00_000,
];

const ALLOCATION_SHIFT = 0.05;

const PMS_MIN_CHANGE = 1_000;

export function milestone(data: TrackerData, today: string): Insight | null {
  const history = netWorthHistory(data, today, 2);
  const [before, now] = history;
  if (!before || !now) return null;
  const crossed = [...MILESTONES]
    .reverse()
    .find((mark) => before.netWorth < mark && now.netWorth >= mark);
  if (!crossed) return null;
  return {
    id: `milestone-${crossed}`,
    kind: 'milestone',
    tone: 'good',
    score: 100,
    milestone: crossed,
    netWorth: now.netWorth,
  };
}

export function netWorthChange(data: TrackerData, month: string, today: string): Insight | null {
  const history = netWorthHistory(data, today, 3);
  const index = history.findIndex((point) => point.month === month);
  const point = history[index];
  const before = history[index - 1];
  if (!point || !before) return null;
  const change = roundMoney(point.netWorth - before.netWorth);
  if (change === 0) return null;
  return {
    id: `net-worth-${month}`,
    kind: 'netWorthChange',
    tone: change > 0 ? 'good' : 'watch',
    score: 35,
    month,
    change,
    netWorth: point.netWorth,
  };
}

function marketShare(data: TrackerData, date: string) {
  let market = 0;
  let total = 0;
  for (const holding of data.holdings) {
    if (holding.date > date) continue;
    const value = holdingValue(holding, data, date);
    total += value;
    if (isMarket(holding, data.settings[0])) market += value;
  }
  return total > 0 ? market / total : null;
}

export function allocation(data: TrackerData, today: string): Insight | null {
  const since = addDays(today, -182);
  const now = marketShare(data, today);
  const earlier = marketShare(data, since);
  if (now === null || earlier === null || Math.abs(now - earlier) < ALLOCATION_SHIFT) return null;
  return {
    id: 'allocation',
    kind: 'allocation',
    tone: 'neutral',
    score: 30,
    share: now,
    earlier,
    since,
  };
}

const STALE_DAYS = 45;

const PPF_LIMIT = 1_50_000;

/** Market investments whose value hasn't been updated for a while. */
export function staleValues(data: TrackerData, today: string): Insight | null {
  const cutoff = addDays(today, -STALE_DAYS);
  const stale = data.holdings
    .filter((holding) => holding.date <= cutoff && isMarket(holding, data.settings[0]))
    .map((holding) => ({
      name: holding.name,
      date: latestValuation(holding.id, data.valuations, today)?.date ?? holding.date,
    }))
    .filter(({ date }) => date < cutoff)
    .sort((a, b) => a.date.localeCompare(b.date));
  const oldest = stale[0];
  if (!oldest) return null;
  return {
    id: `stale-${today.slice(0, 7)}`,
    kind: 'staleValues',
    tone: 'watch',
    score: 46,
    count: stale.length,
    oldest: oldest.date,
    names: stale.slice(0, 3).map((row) => row.name),
  };
}

/** PPF room left this financial year, ₹1.5 lakh an account, more pressing near March. */
export function ppfRoom(data: TrackerData, today: string): Insight | null {
  const ppf = data.holdings.filter((holding) => holding.kind === 'ppf');
  if (ppf.length === 0) return null;
  const { start, end } = financialYearRange(financialYearStart(today));
  let room = 0;
  let contributed = 0;
  for (const holding of ppf) {
    const paid = sum(
      data.contributions.filter(
        (row) =>
          !row.skipped && row.holdingId === holding.id && row.date >= start && row.date <= end,
      ),
    );
    contributed += paid;
    room += Math.max(0, PPF_LIMIT - paid);
  }
  if (room < 1_000) return null;
  const monthsLeft = Math.max(1, monthsUntil(today, end) + 1);
  return {
    id: `ppf-${start}`,
    kind: 'ppfRoom',
    tone: 'neutral',
    score: monthsLeft <= 3 ? 56 : 24,
    room: roundMoney(room),
    contributed: roundMoney(contributed),
    accounts: ppf.length,
    monthsLeft,
    perMonth: roundMoney(room / monthsLeft),
  };
}

/** PMS gain from last month's end to this month's, once both have a valuation. */
export function pmsGain(data: TrackerData, today: string): Insight | null {
  const month = today.slice(0, 7);
  const change = pmsGainChange(data, month);
  if (change === null || Math.abs(change) < PMS_MIN_CHANGE) return null;
  return {
    id: `pms-${month}`,
    kind: 'pmsGain',
    tone: change > 0 ? 'good' : 'watch',
    score: 34,
    month,
    change: roundMoney(change),
  };
}

const MIX_TONES: Record<Tip['tone'], InsightTone> = {
  act: 'watch',
  consider: 'neutral',
  good: 'good',
};

const MIX_SCORES: Record<Tip['tone'], number> = { act: 62, consider: 48, good: 22 };

/**
 * Tips on the portfolio's mix, from Portfolio mix: too much in the market, no gold, one
 * holding carrying too much and the rest. The emergency fund is left to the bank balance
 * insight, which says the same from the bank's side.
 */
export function mixTips(data: TrackerData, today: string): Insight[] {
  const settings = data.settings[0];
  const rows = data.holdings.map((holding) => ({
    holding,
    position: holdingPosition(holding, data, today),
  }));
  const { tips, mix, guide } = reviewMix(rows, data, {
    today,
    ...(settings ? { settings } : {}),
    ...(settings?.retirement?.birthDate ? { birthDate: settings.retirement.birthDate } : {}),
    ...(settings?.retirement?.retireDate ? { retireDate: settings.retirement.retireDate } : {}),
  });
  return tips
    .filter((tip) => tip.kind !== 'emergency')
    .map((tip, index) => ({
      id: `mix-${tip.kind}`,
      kind: 'mixTip',
      tone: MIX_TONES[tip.tone],
      score: MIX_SCORES[tip.tone],
      tip,
      // The most pressing tip stays in today's list until it's dealt with; the rest take turns.
      ...(index === 0 && tip.tone !== 'good' ? { daily: true } : {}),
      equity: mix.share.equity,
      gold: mix.share.gold,
      steady: mix.share.debt + mix.share.cash + mix.share.realEstate,
      guide: guide.equity,
    }));
}
