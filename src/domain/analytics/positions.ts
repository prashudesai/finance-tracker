import type { TrackerData } from '../../data/repository';
import { defaultSettings, type TrackerSettings } from '../../schema/settings';
import { type Holding, PMS_TYPE } from '../../schema/holdings';
import { holdingDisplayName } from '../activity';
import { growthType, type HoldingPosition, holdingPosition } from '../holdings';
import { remembered } from '../memo';

export const isPms = (holding: Holding) => holding.type === PMS_TYPE;

/** Market-linked: funds, shares and NPS, as opposed to deposits and PF. */
export const isMarket = (holding: Holding, settings: TrackerSettings | undefined) =>
  holding.kind === 'nps' ||
  (holding.kind === 'investment' &&
    growthType(holding.type, settings ?? defaultSettings()) === 'market');

export interface PositionRow {
  holding: Holding;
  position: HoldingPosition;
}

/** Every holding with its position. Worked out once for the same records and date. */
export const holdingRows: (data: TrackerData, asOf: string) => readonly PositionRow[] = remembered(
  (data: TrackerData, asOf: string): PositionRow[] =>
    data.holdings.map((holding) => ({ holding, position: holdingPosition(holding, data, asOf) })),
);

export interface CategoryRow {
  name: string;
  current: number;
  invested: number;
  gain: number;
  absolute: number | null;
  share: number;
  count: number;
  rows: PositionRow[];
}

const CATEGORY_NAMES: Record<Holding['kind'], string | null> = {
  investment: null,
  pf: 'PF',
  ppf: 'PPF',
  nps: 'NPS',
};

export const categoryOf = (holding: Holding) => CATEGORY_NAMES[holding.kind] ?? holding.type;

/**
 * A holding's name with its kind in front, for lists of single accounts: PF, PPF and NPS
 * accounts are often named by an account number alone, such as "PF · 100281757735".
 */
export function holdingLabel(holding: Holding, all: readonly Holding[] = [holding]) {
  const name = holdingDisplayName(holding, all);
  const category = CATEGORY_NAMES[holding.kind];
  if (!category || name.toLowerCase().includes(category.toLowerCase())) return name;
  return `${category} · ${name}`;
}

/**
 * Holdings for choosing or comparing: each investment on its own, and all PF, all PPF and
 * all NPS accounts as one row each, so account numbers don't fill the list.
 */
export function holdingGroups(holdings: Holding[]) {
  const groups = new Map<string, { key: string; label: string; holdings: Holding[] }>();
  for (const holding of holdings) {
    const category = CATEGORY_NAMES[holding.kind];
    const key = category ?? holding.id;
    const group = groups.get(key) ?? { key, label: category ?? holding.name, holdings: [] };
    group.holdings.push(holding);
    groups.set(key, group);
  }
  return [...groups.values()];
}

/** Holdings grouped by category, largest first. */
export function portfolioCategories(rows: readonly PositionRow[]): CategoryRow[] {
  const groups = new Map<string, PositionRow[]>();
  for (const row of rows) {
    const name = categoryOf(row.holding);
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  const total = rows.reduce((sum, row) => sum + row.position.current, 0);
  return [...groups]
    .map(([name, items]) => {
      const current = items.reduce((sum, row) => sum + row.position.current, 0);
      const invested = items.reduce((sum, row) => sum + row.position.invested, 0);
      const gain = items.reduce((sum, row) => sum + row.position.gain, 0);
      return {
        name,
        current,
        invested,
        gain,
        absolute: invested > 0 ? gain / invested : null,
        share: total > 0 ? current / total : 0,
        count: items.length,
        rows: items,
      };
    })
    .sort((a, b) => b.current - a.current);
}

export interface MemberPosition {
  member: string;
  invested: number;
  current: number;
  gain: number;
}

export function memberPositions(rows: readonly PositionRow[]): MemberPosition[] {
  const totals = new Map<string, MemberPosition>();
  for (const { holding, position } of rows) {
    const entry = totals.get(holding.member) ?? {
      member: holding.member,
      invested: 0,
      current: 0,
      gain: 0,
    };
    entry.invested += position.invested;
    entry.current += position.current;
    entry.gain += position.gain;
    totals.set(holding.member, entry);
  }
  return [...totals.values()].sort((a, b) => b.current - a.current);
}
