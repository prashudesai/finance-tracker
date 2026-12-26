import { describe, expect, test } from 'vitest';
import { COLLECTIONS, emptyTrackerData, type TrackerData } from '../data/repository';
import { defaultSettings } from '../schema/settings';
import { emergencyNoteSchema, type EmergencyNote, type Loan, type Policy } from '../schema/records';
import type { Holding } from '../schema/holdings';
import { createBackup, parseBackup } from './backup';
import { emergencySummary } from './emergency';
import { searchRecords } from './search';

const today = '2026-12-25';
const holding = (id: string, member: string, extra: Partial<Holding> = {}): Holding => ({
  id,
  kind: 'investment',
  type: 'Fixed Deposits',
  name: id,
  member,
  date: '2026-01-01',
  openingInvested: 1_00_000,
  openingValue: 1_00_000,
  monthly: 0,
  autoContribute: false,
  ...extra,
});
const policy = (id: string, extra: Partial<Policy> = {}): Policy => ({
  id,
  kind: 'life',
  name: id,
  people: ['Alex'],
  cover: 1_00_00_000,
  premium: 20_000,
  every: 'year',
  renewsOn: '2027-08-01',
  nominee: 'Jamie',
  helpline: '1800 000 0000',
  ...extra,
});
const loan = (id: string, member: string, extra: Partial<Loan> = {}): Loan => ({
  id,
  type: id,
  member,
  date: '2026-12-10',
  principal: 5_00_000,
  openingRate: 9,
  openingEmi: 10_000,
  changes: [],
  ...extra,
});
const note = (id: string, addedAt: string): EmergencyNote => ({
  id,
  kind: 'contact',
  name: id,
  phone: '98765 43210',
  addedAt,
});
const data = (extra: Partial<TrackerData> = {}): TrackerData => ({
  ...emptyTrackerData(),
  settings: [{ ...defaultSettings(), familyMembers: ['Alex', 'Jamie'] }],
  ...extra,
});
const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

describe('whose records are shown', () => {
  const all = data({
    holdings: [
      holding('alex', 'Alex'),
      holding('jamie', 'Jamie'),
      holding('shared', 'Household'),
      holding('left', 'Sam'),
    ],
    loans: [loan('car', 'Jamie'), loan('home', '')],
    policies: [
      policy('alex-term'),
      policy('jamie-term', { people: ['Jamie'], cover: 50_00_000 }),
      policy('family', { kind: 'health', people: [], cover: 10_00_000 }),
    ],
  });

  test("a person's own, with anything no current member owns", () => {
    const alex = emergencySummary(all, 'Alex', today);
    expect(ids(alex.holdings.map((row) => row.holding)).sort()).toEqual(['alex', 'left', 'shared']);
    expect(alex.invested).toBe(3_00_000);
    expect(ids(alex.loans.map((row) => row.loan))).toEqual(['home']);
    expect(ids(alex.policies.map((row) => row.policy))).toEqual(['alex-term', 'family']);
    // Health cover isn't life cover, and neither is someone else's.
    expect(alex.life).toBe(1_00_00_000);
  });

  test('everyone shows it all', () => {
    const everyone = emergencySummary(all, null, today);
    expect(everyone.holdings).toHaveLength(4);
    expect(everyone.life).toBe(1_50_00_000);
    expect(everyone.owed).toBe(10_00_000);
    expect(everyone.emis).toBe(20_000);
  });
});

test('ended cover, emptied investments and repaid loans are left out', () => {
  const summary = emergencySummary(
    data({
      policies: [policy('old', { endsOn: '2026-12-24' })],
      holdings: [holding('empty', 'Alex', { openingValue: 0 })],
      loans: [loan('repaid', 'Alex', { principal: 0 })],
    }),
    null,
    today,
  );
  expect(summary.policies).toEqual([]);
  expect(summary.life).toBe(0);
  expect(summary.holdings).toEqual([]);
  expect(summary.loans).toEqual([]);
});

test('a PF account with only a pension balance left is still shown', () => {
  const pf = holding('pf', 'Alex', { kind: 'pf', type: 'PF', openingValue: 0, epsOpening: 40_000 });
  const [row] = emergencySummary(data({ holdings: [pf] }), 'Alex', today).holdings;
  expect(row).toMatchObject({ value: 0, pension: 40_000 });
});

test('a loan that cannot be worked out is shown, not dropped', () => {
  const broken = loan('broken', 'Alex', {
    changes: [{ id: 'c', kind: 'rate', date: '2020-01-01', rate: 9 } as never],
  });
  const { loans } = emergencySummary(data({ loans: [broken] }), 'Alex', today);
  expect(loans).toHaveLength(1);
  expect(loans[0]?.remaining).toBeNull();
});

test('the EMI day is the one set, or the first EMI’s', () => {
  const day = (extra: Partial<Loan>) =>
    emergencySummary(data({ loans: [loan('l', 'Alex', extra)] }), null, today).loans[0]?.dueDay;
  expect(day({ emiDueDay: 5 })).toBe(5);
  // The 31st stays the 31st, though the first EMI fell in a shorter month.
  expect(day({ date: '2026-10-10', emiDueDay: 31 })).toBe(31);
  expect(day({ firstEmiDate: '2027-01-07' })).toBe(7);
  expect(day({})).toBe(10);
});

describe('gaps', () => {
  const gaps = (extra: Partial<TrackerData>) =>
    emergencySummary(data(extra), null, today).gaps.map(
      ({ record, field }) => `${record.id}:${field}`,
    );

  test('names a missing nominee, claims number and person covered', () => {
    const bare: Partial<Policy> = { people: [], nominee: ' ' };
    const term = policy('term', bare);
    delete term.helpline;
    expect(gaps({ policies: [term] })).toEqual(['term:people', 'term:nominee', 'term:helpline']);
    expect(gaps({ policies: [policy('whole')] })).toEqual([]);
  });

  test('only life and health policies need one', () => {
    const car = policy('car', { kind: 'car', people: [] });
    delete car.nominee;
    delete car.helpline;
    expect(gaps({ policies: [car] })).toEqual([]);
  });

  test('with one member, a life policy needn’t say who it covers', () => {
    const settings = [{ ...defaultSettings(), familyMembers: ['Alex'] }];
    expect(gaps({ settings, policies: [policy('term', { people: [] })] })).toEqual([]);
  });

  test('investments need a nominee, except those that seldom have one', () => {
    expect(
      gaps({
        holdings: [
          holding('fd', 'Alex'),
          holding('named', 'Alex', { nominee: 'Jamie' }),
          holding('ring', 'Alex', { type: 'Gold' }),
          holding('flat', 'Alex', { type: 'Real Estate' }),
          holding('cows', 'Alex', { type: 'Dairy', units: { count: 28, name: 'cows' } }),
        ],
      }),
    ).toEqual(['fd:nominee']);
  });
});

test('contacts and places keep the order they were added in', () => {
  const summary = emergencySummary(
    data({
      emergencyNotes: [
        note('second', '2026-02-01T00:00:00.000Z'),
        note('first', '2026-01-01T00:00:00.000Z'),
        { id: 'will', kind: 'place', name: 'Will', where: 'Blue folder', addedAt: '2026' },
      ],
    }),
    'Alex',
    today,
  );
  expect(ids(summary.contacts)).toEqual(['first', 'second']);
  expect(ids(summary.places)).toEqual(['will']);
});

test('a contact needs a number that can be dialled', () => {
  const contact = { id: 'a', kind: 'contact', name: 'A', addedAt: '2026' };
  expect(emergencyNoteSchema.safeParse({ ...contact, phone: 'ask' }).success).toBe(false);
  expect(emergencyNoteSchema.safeParse({ ...contact, phone: '112' }).success).toBe(true);
});

test('a backup keeps them, with nominees', () => {
  const before = data({
    emergencyNotes: [note('first', '2026-01-01T00:00:00.000Z')],
    holdings: [holding('fd', 'Alex', { nominee: 'Jamie' })],
  });
  const restored = parseBackup(createBackup(before, `${today}T00:00:00.000Z`));
  expect(JSON.stringify(restored)).toContain('98765 43210');
  expect(COLLECTIONS.holdings.parse(before.holdings[0])).toMatchObject({ nominee: 'Jamie' });
});

test('search finds a contact, a nominee and the page itself', () => {
  const records = data({
    emergencyNotes: [note('Priya', '2026')],
    holdings: [holding('fd', 'Alex', { nominee: 'Jamie' })],
  });
  const find = (query: string) =>
    searchRecords(records, query, 'all', today).results.map((row) => [row.title, row.path]);
  expect(find('priya')).toEqual([['Priya', '/emergency']]);
  expect(find('jamie')).toEqual([['fd', '/investments']]);
  const { pages } = searchRecords(records, 'emergency summary', 'all', today);
  expect(pages.map((page) => [page.title, page.path])).toEqual([
    ['Emergency summary', '/emergency'],
  ]);
});

test('money in the bank is counted, unless a savings account already is', () => {
  const records = data({
    monthlyBalances: [{ month: '2026-12', startBalance: 2_00_000 }],
    income: [{ id: 'i', date: '2026-12-01', member: 'Alex', source: 'Salary', amount: 50_000 }],
  });
  expect(emergencySummary(records, null, today).bank).toBe(2_50_000);
  expect(emergencySummary(data(), null, today).bank).toBeNull();
  const settings = [{ ...defaultSettings(), bankInNetWorth: false }];
  expect(emergencySummary({ ...records, settings }, null, today).bank).toBeNull();
});
