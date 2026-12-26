import { describe, expect, test } from 'vitest';
import { emptyTrackerData, type TrackerData } from '../data/repository';
import { policySchema, type Policy } from '../schema/records';
import { selectView } from '../store/tracker';
import { attentionItems } from './analytics/attention';
import { netWorth } from './analytics/netWorth';
import { createBackup, parseBackup } from './backup';
import {
  insuranceSummary,
  nextRenewal,
  policiesDue,
  policyStatus,
  premiumExpense,
  premiumRecorded,
  sortPolicies,
  yearlyPremium,
} from './insurance';
import { reminderCalendar } from './reminders';
import { searchRecords } from './search';

const today = '2026-12-25';
const policy = (extra: Partial<Policy> = {}): Policy => ({
  id: 'p',
  kind: 'health',
  name: 'Family health',
  people: [],
  cover: 10_00_000,
  premium: 24_000,
  every: 'year',
  renewsOn: '2027-01-06',
  ...extra,
});
const term = policy({
  id: 't',
  kind: 'life',
  name: 'Term life',
  cover: 1_50_00_000,
  premium: 22_000,
  renewsOn: '2027-08-14',
  nominee: 'Jamie',
});
const without = (row: Policy) => {
  const copy = { ...row };
  delete copy.renewsOn;
  return copy;
};
const data = (overrides: Partial<TrackerData> = {}): TrackerData => ({
  ...emptyTrackerData(),
  ...overrides,
});

describe('when a policy is due', () => {
  test.each([
    ['2027-01-24', 'due', 30],
    ['2027-01-25', 'upcoming', 31],
    [today, 'due', 0],
    ['2026-12-24', 'overdue', -1],
  ])('a yearly premium on %s is %s', (renewsOn, kind, days) => {
    expect(policyStatus(policy({ renewsOn }), today)).toEqual({ kind, days, date: renewsOn });
  });

  test('a monthly premium is brought up five days ahead, not all month', () => {
    const at = (renewsOn: string) => policyStatus(policy({ every: 'month', renewsOn }), today).kind;
    expect(at('2026-12-30')).toBe('due');
    expect(at('2026-12-31')).toBe('upcoming');
  });

  test('cover that ends stops asking for premiums, warns, then drops out', () => {
    // Its last premium runs to the end, so nothing more is due.
    const last = policy({ renewsOn: '2027-01-10', endsOn: '2027-01-10' });
    expect(policyStatus(last, today)).toEqual({ kind: 'ending', date: '2027-01-10', days: 16 });
    expect(yearlyPremium(last, today)).toBe(0);
    expect(policyStatus(last, '2027-01-10').kind).toBe('ending');
    expect(policyStatus(last, '2027-01-11').kind).toBe('ended');
    expect(insuranceSummary([last], '2027-01-11')).toMatchObject({ running: 0, health: 0 });
    expect(policiesDue([last], '2027-01-11')).toEqual([]);
  });

  test('one paid once is never due', () => {
    const rest = without(policy({ every: 'once' }));
    expect(policyStatus(rest, today)).toEqual({ kind: 'paid', date: null });
    expect(nextRenewal(rest, today)).toBeNull();
    expect(yearlyPremium(rest, today)).toBe(0);
  });

  test('every policy except one paid once needs a renewal date', () => {
    const rest = without(policy());
    expect(policySchema.safeParse(rest).error?.issues[0]?.path).toEqual(['renewsOn']);
    expect(policySchema.safeParse({ ...rest, every: 'once' }).success).toBe(true);
  });
});

describe('the next renewal', () => {
  test('moves on one period, whether paid early or late', () => {
    expect(nextRenewal(policy(), today)).toBe('2028-01-06');
    expect(nextRenewal(policy({ renewsOn: '2026-12-01' }), today)).toBe('2027-12-01');
    expect(nextRenewal(policy({ every: 'quarter' }), today)).toBe('2027-04-06');
  });

  test('lands after today when it was left for years, and keeps the day of the month', () => {
    expect(nextRenewal(policy({ renewsOn: '2023-12-25' }), today)).toBe('2027-12-25');
    expect(nextRenewal(policy({ every: 'month', renewsOn: '2026-10-31' }), today)).toBe(
      '2026-12-31',
    );
  });
});

describe('totals', () => {
  test('add cover by kind and the yearly cost of each payment', () => {
    const monthly = policy({ id: 'm', kind: 'car', every: 'month', premium: 1_000 });
    const half = policy({ id: 'h', kind: 'bike', every: 'half', premium: 900 });
    expect(insuranceSummary([policy(), term, monthly, half], today)).toMatchObject({
      running: 4,
      life: 1_50_00_000,
      health: 10_00_000,
      yearly: 24_000 + 22_000 + 12_000 + 1_800,
    });
  });

  test('a missing nominee is noted for life and health only', () => {
    const car = policy({ id: 'c', kind: 'car', name: 'Car' });
    const blank = policy({ id: 'b', kind: 'life', name: 'LIC', nominee: ' ' });
    const { noNominee } = insuranceSummary([policy(), term, car, blank], today);
    expect(noNominee.map((row) => row.name)).toEqual(['Family health', 'LIC']);
  });

  test('cover never counts towards net worth', () => {
    expect(netWorth(data({ policies: [policy(), term] }), today).netWorth).toBe(0);
  });

  test('what needs doing comes first, and ended cover last', () => {
    const ended = policy({ id: 'e', name: 'Old', endsOn: '2020-01-01' });
    const late = policy({ id: 'l', name: 'Late', renewsOn: '2026-12-01' });
    expect(
      sortPolicies([ended, term, policy(), late], today).map((row) => row.policy.name),
    ).toEqual(['Late', 'Family health', 'Term life', 'Old']);
  });
});

describe('a premium already in expenses', () => {
  const paid = { date: today, amount: 24_000 };
  const expense = premiumExpense(policy(), { id: 'x', ...paid });

  test('is saved under Insurance, as the expense form does', () => {
    expect(expense).toMatchObject({
      category: 'Insurance',
      subcategory: 'Health insurance',
      isAnnual: true,
      amount: 24_000,
    });
    expect(premiumExpense(policy({ every: 'month' }), { id: 'x', ...paid }).isAnnual).toBe(false);
  });

  test('is found near the date and amount, and not otherwise', () => {
    const found = (row: Partial<typeof expense>, every: Policy['every'] = 'year') =>
      premiumRecorded(
        { expenses: [{ ...expense, ...row }], recurringRules: [] },
        policy({ every }),
        paid,
      );
    expect(found({ date: '2026-12-02' })).toEqual({ by: 'expense', date: '2026-12-02' });
    expect(found({ date: '2026-11-24' })).toBeNull();
    expect(found({ amount: 23_000 })).toBeNull();
    expect(found({ category: 'Healthcare' })).toBeNull();
    // Last month's premium isn't this month's.
    expect(found({ date: '2026-11-25' }, 'month')).toBeNull();
  });

  test('is found in a recurring item at its amount this month', () => {
    const rule = {
      id: 'r',
      kind: 'expense' as const,
      name: 'Health premium',
      day: 6,
      startMonth: '2026-01',
      paused: false,
      category: 'Insurance',
      subcategory: '',
      isAnnual: false,
      amount: 2_000,
      amountChanges: [{ month: '2026-06', amount: 24_000 }],
    };
    const by = (extra: object = {}) =>
      premiumRecorded({ expenses: [], recurringRules: [{ ...rule, ...extra }] }, policy(), paid);
    expect(by()).toEqual({ by: 'recurring', name: 'Health premium' });
    expect(by({ paused: true })).toBeNull();
    expect(by({ endMonth: '2026-11' })).toBeNull();
  });
});

describe('across the app', () => {
  const state = data({ policies: [policy({ number: 'SH-4821' }), term] });

  test('the attention list has a renewal until it is marked as renewed', () => {
    const labels = (day: string, view = state) =>
      attentionItems(view, view, day, 0)
        .filter((row) => row.path === '/insurance')
        .map((row) => row.label);
    expect(labels('2026-12-06')).toEqual([]);
    expect(labels('2026-12-07')).toEqual(['Family health renews 6 Jan']);
    expect(labels('2027-02-01')).toEqual(['Family health was due for renewal 6 Jan']);
    expect(labels('2027-02-01', data({ policies: [policy({ renewsOn: '2028-01-06' })] }))).toEqual(
      [],
    );
  });

  test('the calendar repeats a renewal until the cover ends, with no amounts', () => {
    const file = reminderCalendar(data({ policies: [policy({ endsOn: '2030-01-06' })] }), today);
    expect(file).toContain('UID:policy-p@finance-tracker');
    expect(file).toContain('DTSTART;VALUE=DATE:20270106');
    expect(file).toContain('RRULE:FREQ=MONTHLY;INTERVAL=12;BYMONTHDAY=6;UNTIL=20300105');
    expect(file).toContain('Family health cover ends');
    expect(file).not.toContain('24');
  });

  test('search finds a policy by its number', () => {
    const { results } = searchRecords(state, '4821', 'insurance', today);
    expect(results).toMatchObject([{ title: 'Family health', state: { policy: 'p' } }]);
  });

  test("one person's view has their policies and the household's", () => {
    const family = data({
      settings: [{ familyMembers: ['Alex', 'Jamie'] } as TrackerData['settings'][number]],
      policies: [policy(), { ...term, people: ['Alex'] }],
    });
    expect(selectView(family, 'Alex').policies).toHaveLength(2);
    expect(selectView(family, 'Jamie').policies.map((row) => row.id)).toEqual(['p']);
  });

  test('a backup keeps policies, and one from before them still opens', () => {
    const file = createBackup(state, today);
    expect(parseBackup(file).policies).toEqual(state.policies);
    const older = JSON.parse(file) as { data: Partial<TrackerData> };
    delete older.data.policies;
    expect(parseBackup(JSON.stringify(older)).policies).toEqual([]);
  });
});
