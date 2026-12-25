import type { TrackerData } from '../data/repository';
import type { Expense, Policy } from '../schema/records';
import { addDays, addMonths, roundMoney, toDayNumber } from './calendar';
import { amountAt } from './recurring';

export const INSURANCE_CATEGORY = 'Insurance';

export const POLICY_KIND_LABELS: Record<Policy['kind'], string> = {
  life: 'Life',
  health: 'Health',
  car: 'Car',
  bike: 'Bike',
  home: 'Home',
  other: 'Other',
};

/** The expense subcategory a premium is saved under. */
const SUBCATEGORIES: Record<Policy['kind'], string> = {
  life: 'Term insurance',
  health: 'Health insurance',
  car: 'Car insurance',
  bike: 'Bike insurance',
  home: 'Any other',
  other: 'Any other',
};

/** Months from one premium to the next. One paid once never falls due again. */
export const PREMIUM_MONTHS: Record<Policy['every'], number | null> = {
  month: 1,
  quarter: 3,
  half: 6,
  year: 12,
  once: null,
};

/** Days ahead a renewal is brought up. Monthly premiums get less, or they'd always be due. */
export const RENEWAL_NOTICE_DAYS = 30;
export const MONTHLY_NOTICE_DAYS = 5;

export type PolicyStatus =
  /** The cover's own end date has passed. */
  | { kind: 'ended'; date: string }
  | { kind: 'overdue' | 'due' | 'upcoming'; date: string; days: number }
  /** Nothing more to pay, and the cover ends within the notice period. */
  | { kind: 'ending'; date: string; days: number }
  /** Nothing more to pay. The date is when the cover ends, if it's known. */
  | { kind: 'paid'; date: string | null };

/** The date the next premium is due, or null once there's nothing more to pay. */
export function premiumDue(policy: Policy) {
  if (policy.every === 'once' || !policy.renewsOn) return null;
  // The last premium paid runs to the end of the cover.
  return policy.endsOn && policy.renewsOn >= policy.endsOn ? null : policy.renewsOn;
}

export function policyStatus(policy: Policy, today: string): PolicyStatus {
  const { endsOn } = policy;
  if (endsOn && endsOn < today) return { kind: 'ended', date: endsOn };
  const due = premiumDue(policy);
  if (due) {
    const days = toDayNumber(due) - toDayNumber(today);
    const notice = policy.every === 'month' ? MONTHLY_NOTICE_DAYS : RENEWAL_NOTICE_DAYS;
    return { kind: days < 0 ? 'overdue' : days <= notice ? 'due' : 'upcoming', date: due, days };
  }
  const left = endsOn ? toDayNumber(endsOn) - toDayNumber(today) : null;
  if (endsOn && left !== null && left <= RENEWAL_NOTICE_DAYS) {
    return { kind: 'ending', date: endsOn, days: left };
  }
  return { kind: 'paid', date: endsOn ?? null };
}

/** The renewal after this one: a full period on, and past today when it was left for long. */
export function nextRenewal(policy: Policy, today: string) {
  const months = PREMIUM_MONTHS[policy.every];
  if (months === null || !policy.renewsOn) return null;
  let next = policy.renewsOn;
  for (let index = 1; next <= today || index === 1; index++) {
    next = addMonths(policy.renewsOn, index * months);
  }
  return next;
}

/** What a policy costs in a year. Nothing once the cover ends or its premiums are all paid. */
export function yearlyPremium(policy: Policy, today: string) {
  const months = PREMIUM_MONTHS[policy.every];
  if (months === null || policyStatus(policy, today).kind === 'ended' || !premiumDue(policy)) {
    return 0;
  }
  return roundMoney((policy.premium * 12) / months);
}

/** Totals across policies still running. Cover isn't money owned, so net worth leaves it out. */
export function insuranceSummary(policies: Policy[], today: string) {
  const running = policies.filter((policy) => policyStatus(policy, today).kind !== 'ended');
  const cover = (kind: Policy['kind']) =>
    roundMoney(
      running
        .filter((policy) => policy.kind === kind)
        .reduce((sum, policy) => sum + (policy.cover ?? 0), 0),
    );
  return {
    running: running.length,
    life: cover('life'),
    health: cover('health'),
    yearly: roundMoney(running.reduce((sum, policy) => sum + yearlyPremium(policy, today), 0)),
    overdue: running.filter((policy) => policyStatus(policy, today).kind === 'overdue'),
    /** Life and health policies with nobody named to receive the money. */
    noNominee: running.filter(
      (policy) => (policy.kind === 'life' || policy.kind === 'health') && !policy.nominee?.trim(),
    ),
  };
}

const URGENCY: Record<PolicyStatus['kind'], number> = {
  overdue: 0,
  due: 1,
  ending: 1,
  upcoming: 2,
  paid: 3,
  ended: 4,
};

/** What needs doing first, then the soonest renewal, with ended policies last. */
export function sortPolicies(policies: Policy[], today: string) {
  return policies
    .map((policy) => ({ policy, status: policyStatus(policy, today) }))
    .sort(
      (a, b) =>
        URGENCY[a.status.kind] - URGENCY[b.status.kind] ||
        (a.status.date ?? '9999').localeCompare(b.status.date ?? '9999') ||
        a.policy.name.localeCompare(b.policy.name),
    );
}

/** Policies to bring up now: a premium due or missed, or cover about to end. */
export const policiesDue = (policies: Policy[], today: string) =>
  sortPolicies(policies, today).filter(({ status }) =>
    ['overdue', 'due', 'ending'].includes(status.kind),
  );

/** The premium as an expense, under the same names the expense form uses. */
export const premiumExpense = (
  policy: Policy,
  { id, date, amount }: { id: string; date: string; amount: number },
): Expense => ({
  id,
  date,
  category: INSURANCE_CATEGORY,
  subcategory: SUBCATEGORIES[policy.kind],
  amount,
  isAnnual: policy.every === 'year',
  notes: policy.name,
});

/** Days either side of the payment that the same premium may already be recorded. */
const SAME_PREMIUM_DAYS = 30;

/**
 * Whether this premium already reaches expenses, from a statement import, by hand or through a
 * recurring item, so marking it as renewed doesn't count it twice.
 */
export function premiumRecorded(
  data: Pick<TrackerData, 'expenses' | 'recurringRules'>,
  policy: Policy,
  { date, amount }: { date: string; amount: number },
): { by: 'expense'; date: string } | { by: 'recurring'; name: string } | null {
  // A shorter period's last premium must not look like this one.
  const months = PREMIUM_MONTHS[policy.every] ?? 12;
  const window = Math.min(SAME_PREMIUM_DAYS, months * 14);
  const from = addDays(date, -window);
  const to = addDays(date, window);
  const near = (value: number) => Math.abs(value - amount) < 1;
  const expense = data.expenses
    .filter(
      (row) =>
        row.category === INSURANCE_CATEGORY &&
        near(row.amount) &&
        row.date >= from &&
        row.date <= to,
    )
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (expense) return { by: 'expense', date: expense.date };
  const rule = data.recurringRules.find(
    (row) =>
      row.kind === 'expense' &&
      !row.paused &&
      row.category === INSURANCE_CATEGORY &&
      near(amountAt(row, date.slice(0, 7)) ?? 0) &&
      (!row.endMonth || row.endMonth >= date.slice(0, 7)),
  );
  return rule ? { by: 'recurring', name: rule.name } : null;
}
