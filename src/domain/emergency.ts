import type { TrackerData } from '../data/repository';
import type {
  EmergencyContact,
  EmergencyNote,
  EmergencyPlace,
  Loan,
  Policy,
} from '../schema/records';
import type { Holding } from '../schema/holdings';
import { bankBalances } from './analytics/netWorth';
import { holdingRows } from './analytics/positions';
import { roundMoney } from './calendar';
import { policyStatus, type PolicyStatus } from './insurance';
import { firstEmiDue } from './paidBeforeTracking';
import { assetSplit } from './portfolioMix';
import { summarizeLoans, totalMonthlyEmi, totalOutstanding } from './summary';

/** A detail the family would need and nobody has written down. */
export type EmergencyGap =
  | { field: 'nominee'; collection: 'holdings'; record: Holding }
  | { field: 'nominee' | 'helpline' | 'people'; collection: 'policies'; record: Policy };

export interface EmergencyLoan {
  loan: Loan;
  /** Null when its history can't be replayed, so what's owed isn't known. */
  remaining: number | null;
  emi: number;
  /** Day of the month its EMI is due. */
  dueDay: number;
}

export interface EmergencySummary {
  life: number;
  invested: number;
  /**
   * The household's money in the bank, or null when it isn't known, or when a savings account is
   * already among the investments.
   */
  bank: number | null;
  owed: number;
  emis: number;
  policies: { policy: Policy; status: PolicyStatus }[];
  /** With the pension balance beside a PF account, which isn't part of its value. */
  holdings: { holding: Holding; value: number; pension: number }[];
  loans: EmergencyLoan[];
  contacts: EmergencyContact[];
  places: EmergencyPlace[];
  gaps: EmergencyGap[];
}

const KIND_ORDER: Record<Policy['kind'], number> = {
  life: 0,
  health: 1,
  home: 2,
  car: 3,
  bike: 4,
  other: 5,
};

const claimed = (policy: Policy) => policy.kind === 'life' || policy.kind === 'health';

/** Gold, property, cash and things counted in units, such as cattle, seldom have a nominee. */
function takesNominee(holding: Holding, settings: TrackerData['settings'][number] | undefined) {
  if (holding.units) return false;
  const { equity = 0, debt = 0 } = assetSplit(holding, settings);
  return equity + debt > 0;
}

const sameOrder = (a: EmergencyNote, b: EmergencyNote) =>
  a.addedAt.localeCompare(b.addedAt) || a.id.localeCompare(b.id);

/**
 * What the family would need if this person couldn't be reached, or for the whole family with
 * null. A person's includes what no one member owns, such as a household loan, so nothing is
 * left out of sight.
 */
export function emergencySummary(
  data: TrackerData,
  person: string | null,
  today: string,
): EmergencySummary {
  const settings = data.settings[0];
  const members = settings?.familyMembers ?? [];
  const theirs = (member: string) =>
    person === null || member === person || !members.includes(member);

  const policies = data.policies
    .filter(
      ({ people }) =>
        person === null || people.length === 0 || people.some((covered) => theirs(covered)),
    )
    .map((policy) => ({ policy, status: policyStatus(policy, today) }))
    .filter(({ status }) => status.kind !== 'ended')
    .sort(
      (a, b) =>
        KIND_ORDER[a.policy.kind] - KIND_ORDER[b.policy.kind] ||
        (b.policy.cover ?? 0) - (a.policy.cover ?? 0) ||
        a.policy.name.localeCompare(b.policy.name),
    );

  const holdings = holdingRows(data, today)
    .filter(({ holding }) => theirs(holding.member))
    .map(({ holding, position }) => ({ holding, value: position.current, pension: position.eps }))
    .filter(({ value, pension }) => value > 0 || pension > 0)
    .sort((a, b) => b.value - a.value || a.holding.name.localeCompare(b.holding.name));

  const summaries = summarizeLoans(data, today).filter(
    ({ member, ledger }) => theirs(member) && (ledger === null || ledger.remaining > 0),
  );
  const loans = summaries.flatMap(({ id, ledger }): EmergencyLoan[] => {
    const loan = data.loans.find((row) => row.id === id);
    if (!loan) return [];
    return [
      {
        loan,
        remaining: ledger?.remaining ?? null,
        emi: ledger?.emi ?? 0,
        dueDay: loan.emiDueDay ?? Number(firstEmiDue(loan).slice(-2)),
      },
    ];
  });

  const notes = [...data.emergencyNotes].sort(sameOrder);
  const gaps: EmergencyGap[] = [
    ...policies.flatMap(({ policy }): EmergencyGap[] => {
      if (!claimed(policy)) return [];
      const gap = (field: 'nominee' | 'helpline' | 'people') => ({
        field,
        collection: 'policies' as const,
        record: policy,
      });
      return [
        // A life policy that names nobody would count towards everyone's cover.
        ...(policy.kind === 'life' && policy.people.length === 0 && members.length > 1
          ? [gap('people')]
          : []),
        ...(policy.nominee?.trim() ? [] : [gap('nominee')]),
        ...(policy.helpline?.trim() ? [] : [gap('helpline')]),
      ];
    }),
    ...holdings
      .filter(({ holding }) => !holding.nominee?.trim() && takesNominee(holding, settings))
      .map(({ holding }) => ({
        field: 'nominee' as const,
        collection: 'holdings' as const,
        record: holding,
      })),
  ];

  const inBank = settings?.bankInNetWorth === false ? null : bankBalances(data)(today.slice(0, 7));

  return {
    life: roundMoney(
      policies
        .filter(({ policy }) => policy.kind === 'life')
        .reduce((sum, { policy }) => sum + (policy.cover ?? 0), 0),
    ),
    invested: roundMoney(holdings.reduce((sum, { value }) => sum + value, 0)),
    bank: inBank !== null && inBank > 0 ? inBank : null,
    owed: roundMoney(totalOutstanding(summaries)),
    emis: roundMoney(totalMonthlyEmi(summaries)),
    policies,
    holdings,
    loans,
    contacts: notes.filter((note) => note.kind === 'contact'),
    places: notes.filter((note) => note.kind === 'place'),
    gaps,
  };
}
