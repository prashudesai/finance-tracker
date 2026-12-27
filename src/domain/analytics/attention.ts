import type { TrackerData } from '../../data/repository';
import { type Payout, PMS_TYPE } from '../../schema/holdings';
import { budgetToPlan } from '../budget';
import { addDays, financialYearLabel, lastDayOfMonth, toDayNumber } from '../calendar';
import { duePayouts, latestValuation, maturingHoldings } from '../holdings';
import { policiesDue } from '../insurance';
import { emiReminders, missedEmis } from '../reminders';
import { activeContributions, trackingStart } from './flows';
import { categoryOf, isPms } from './positions';
import { monthsToReview } from './reviews';
import { inMonth } from './shared';

/** Holdings whose value nobody has confirmed against a statement yet. */
export const unverifiedHoldings = (data: TrackerData) =>
  data.holdings.filter((holding) => !latestValuation(holding.id, data.valuations));

/** A value checked against a statement this recently doesn't need checking again yet. */
export const VALUE_FRESH_DAYS = 30;

/** When a holding's value was last checked and how many days ago, or null if never. */
export function lastChecked(
  holdingId: string,
  data: Pick<TrackerData, 'valuations'>,
  today: string,
) {
  const valuation = latestValuation(holdingId, data.valuations);
  if (!valuation) return null;
  return { date: valuation.date, days: toDayNumber(today) - toDayNumber(valuation.date) };
}

/** Scheduled contributions this month that no one has checked against a statement. */
export function uncheckedContributions(data: TrackerData, month: string) {
  const ids = new Set(data.holdings.map((holding) => holding.id));
  return activeContributions(data).filter(
    (row) => row.automatic && !row.confirmed && ids.has(row.holdingId) && inMonth(row.date, month),
  );
}

/** Cloud sync this recent means the records are already safe. */
const SYNC_COVERS_DAYS = 7;

export function syncedRecently(syncedOn: string | null, today: string) {
  return syncedOn !== null && toDayNumber(today) - toDayNumber(syncedOn) < SYNC_COVERS_DAYS;
}

/** Reminds someone to export when records exist, the last backup is old and sync has lapsed. */
export function backupStatus(data: TrackerData, today: string, syncedOn: string | null = null) {
  const settings = data.settings[0];
  const days = settings?.backupReminderDays ?? 30;
  const last = settings?.lastBackupOn;
  const age = last ? toDayNumber(today) - toDayNumber(last) : null;
  const hasRecords = data.income.length + data.expenses.length + data.holdings.length > 0;
  return {
    due:
      days > 0 && hasRecords && (age === null || age >= days) && !syncedRecently(syncedOn, today),
    label: age === null ? 'No backup exported yet' : `Last backup was ${age} days ago`,
  };
}

/** Tells the destination page which review to open. */
export type AttentionTarget =
  | { review: string }
  | { panel: 'data' | 'family' }
  | { confirm: true }
  | { commitments: true }
  | { open: string }
  | { budgetYear: number }
  | { policy: string };

export interface AttentionItem {
  label: string;
  path: string;
  state: AttentionTarget;
  /** An EMI that can be marked as paid here: due soon, or missed and so not to be hidden. */
  emi?: { loanId: string; date: string; missed: boolean };
  /** Interest due from a holding, which can be marked as received here. */
  payout?: Payout;
  /** A holding at or near maturity, whose principal can be marked as received here. */
  maturity?: { holdingId: string; date: string; value: number };
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const needs = (count: number, noun: string) =>
  `${count} ${noun}${count === 1 ? ' needs' : 's need'}`;

/** `view` is the selected profile's records. Bank balances belong to the whole household. */
export function attentionItems(
  view: TrackerData,
  household: TrackerData,
  today: string,
  pendingRecurring: number,
  syncedOn: string | null = null,
): AttentionItem[] {
  const items: AttentionItem[] = [];
  const current = today.slice(0, 7);
  const incomplete = monthsToReview(household, today);
  const [latest] = incomplete;
  if (latest) {
    items.push({
      label: `${needs(incomplete.length, 'household month')} balance review`,
      path: '/cash-flow',
      state: { review: latest, ...(incomplete.length > 1 ? { reviewAll: true } : {}) },
    });
  }
  for (const { loanId, name, date } of emiReminders(view, today)) {
    items.push({
      label: `${name} EMI due ${date === today ? 'today' : 'tomorrow'}`,
      path: '/cash-flow',
      state: { commitments: true },
      emi: { loanId, date, missed: false },
    });
  }
  for (const { loanId, name, date } of missedEmis(view, today, trackingStart(view))) {
    items.push({
      label: `${name} EMI for ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} isn't recorded`,
      path: '/cash-flow',
      state: { commitments: true },
      emi: { loanId, date, missed: true },
    });
  }
  if (addDays(today, 1) === lastDayOfMonth(current)) {
    items.push({
      label: 'Month-end review is tomorrow',
      path: '/cash-flow',
      state: { commitments: true },
    });
  }
  // Asked for from the 1st, and stays until this month's value is in.
  const pmsOutOfDate = view.holdings.filter(isPms).some((holding) => {
    if (holding.date.slice(0, 7) >= current) return false;
    const valuation = latestValuation(holding.id, view.valuations, today);
    return valuation?.date.slice(0, 7) !== current;
  });
  if (pmsOutOfDate) {
    items.push({
      label: `Update ${PMS_TYPE} current value`,
      path: '/investments',
      state: { open: PMS_TYPE },
    });
  }
  for (const payout of duePayouts(view.holdings, view.payouts, today)) {
    const holding = view.holdings.find((row) => row.id === payout.holdingId);
    if (!holding) continue;
    items.push({
      label: `${holding.name} ${payout.amount > 0 ? `interest of ₹${Math.round(payout.amount).toLocaleString('en-IN')}` : 'payout'} due ${Number(payout.date.slice(8))} ${MONTH_NAMES[Number(payout.date.slice(5, 7)) - 1]?.slice(0, 3) ?? ''}`,
      path: '/investments',
      state: { open: categoryOf(holding) },
      payout,
    });
  }
  for (const { holding, value } of maturingHoldings(view.holdings, view, today)) {
    const date = holding.maturity ?? today;
    const day = `${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]?.slice(0, 3) ?? ''}`;
    items.push({
      label: `${holding.name} ${date <= today ? 'matured' : 'matures'} ${day}: ₹${Math.round(value).toLocaleString('en-IN')} due back`,
      path: '/investments',
      state: { open: categoryOf(holding) },
      maturity: { holdingId: holding.id, date, value },
    });
  }
  for (const { policy, status } of policiesDue(view.policies, today)) {
    const date = status.date ?? today;
    const day = `${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]?.slice(0, 3) ?? ''}`;
    items.push({
      label:
        status.kind === 'ending'
          ? `${policy.name} cover ends ${day}`
          : `${policy.name} ${status.kind === 'overdue' ? 'was due for renewal' : 'renews'} ${day}`,
      path: '/insurance',
      state: { policy: policy.id },
    });
  }
  const unplanned = budgetToPlan(household, today);
  if (unplanned !== null) {
    items.push({
      label: `Plan your budget for ${financialYearLabel(unplanned)}`,
      path: '/analytics/budget',
      state: { budgetYear: unplanned },
    });
  }
  const backup = backupStatus(household, today, syncedOn);
  if (backup.due) {
    items.push({ label: backup.label, path: '/settings', state: { panel: 'data' } });
  }
  const unverified = unverifiedHoldings(view).length;
  if (unverified > 0) {
    items.push({
      label: `${needs(unverified, 'valuation')} confirmation`,
      path: '/investments',
      state: { confirm: true },
    });
  }
  const unchecked = uncheckedContributions(view, current).length;
  if (unchecked > 0 && today === lastDayOfMonth(current)) {
    items.push({
      label: `${unchecked} automatic ${unchecked === 1 ? 'entry needs' : 'entries need'} a statement check`,
      path: '/cash-flow',
      state: { review: current },
    });
  }
  if (pendingRecurring > 0) {
    items.push({
      label: `${pendingRecurring} recurring item${pendingRecurring === 1 ? '' : 's'} due`,
      path: '/cash-flow',
      state: { commitments: true },
    });
  }
  return items;
}
