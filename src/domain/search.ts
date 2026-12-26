import type { TrackerData } from '../data/repository';
import { categoryOf } from './analytics/positions';
import { isEmi } from './analytics/repayments';
import { POLICY_KIND_LABELS } from './insurance';
import { summarizeLoans } from './summary';

export const SEARCH_KINDS = [
  { value: 'all', label: 'All records' },
  { value: 'income', label: 'Income' },
  { value: 'expense', label: 'Expense' },
  { value: 'investment', label: 'Investment' },
  { value: 'debt', label: 'Debt' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'emergency', label: 'Emergency summary' },
] as const;

export type SearchKind = (typeof SEARCH_KINDS)[number]['value'];

export interface SearchResult {
  id: string;
  kind: Exclude<SearchKind, 'all'>;
  title: string;
  detail: string;
  /** Left out for something with no amount, such as a contact. */
  amount?: number;
  date: string;
  path: string;
  /** Tells the destination page which record to open. */
  state: SearchTarget;
}

export type SearchTarget =
  | { found: { kind: 'income' | 'expense'; id: string; month: string } }
  | { open: string }
  | { loan: string }
  | { policy: string }
  | null;

const MIN_QUERY_LENGTH = 2;
export const SEARCH_LIMIT = 40;

/** Drops the rupee sign and commas, so 25,000 and ₹25000 both find 25000. */
const normalize = (value: string | number | undefined) =>
  String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[₹,]/g, '')
    .trim();

/** Every search term must match. Results are newest first, capped, with the full count. */
export function searchRecords(data: TrackerData, query: string, kind: SearchKind, today: string) {
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  if (normalize(query).length < MIN_QUERY_LENGTH) return { total: 0, results: [] };

  const candidates: (SearchResult & { fields: (string | number | undefined)[] })[] = [
    ...data.income.map((row) => ({
      id: row.id,
      kind: 'income' as const,
      title: row.source,
      detail: row.member,
      amount: row.amount,
      date: row.date,
      path: '/cash-flow',
      state: { found: { kind: 'income' as const, id: row.id, month: row.date.slice(0, 7) } },
      fields: [row.member, row.source, row.notes, row.date, row.amount, 'income'],
    })),
    ...data.expenses.map((row) => ({
      id: row.id,
      kind: 'expense' as const,
      title: row.subcategory || row.category,
      detail: isEmi(row) ? 'Loan repayment' : row.category,
      amount: row.amount,
      date: row.date,
      path: '/cash-flow',
      state: { found: { kind: 'expense' as const, id: row.id, month: row.date.slice(0, 7) } },
      fields: [row.category, row.subcategory, row.notes, row.date, row.amount, 'expense'],
    })),
    ...data.holdings.map((row) => ({
      id: row.id,
      kind: 'investment' as const,
      title: row.name,
      detail: `${categoryOf(row)} · ${row.member}`,
      amount: row.openingInvested,
      date: row.date,
      path: '/investments',
      state: { open: categoryOf(row) },
      fields: [
        row.name,
        row.type,
        row.member,
        row.notes,
        row.nominee,
        row.date,
        row.openingInvested,
        'investment',
      ],
    })),
    ...summarizeLoans(data, today).map((row) => ({
      id: row.id,
      kind: 'debt' as const,
      title: row.type,
      detail: row.member,
      amount: row.ledger?.remaining ?? 0,
      date: data.loans.find((loan) => loan.id === row.id)?.date ?? '',
      path: '/debts',
      state: { loan: row.id },
      fields: [row.type, row.member, row.ledger?.remaining, row.ledger?.emi, 'debt', 'loan'],
    })),
    ...data.policies.map((row) => ({
      id: row.id,
      kind: 'insurance' as const,
      title: row.name,
      detail: row.insurer || `${POLICY_KIND_LABELS[row.kind]} insurance`,
      amount: row.cover ?? row.premium,
      date: row.renewsOn ?? row.endsOn ?? '',
      path: '/insurance',
      state: { policy: row.id },
      fields: [
        row.name,
        row.insurer,
        row.number,
        POLICY_KIND_LABELS[row.kind],
        ...row.people,
        row.nominee,
        row.notes,
        row.renewsOn,
        row.cover,
        row.premium,
        'insurance',
        'policy',
      ],
    })),
    ...data.emergencyNotes.map((row) => ({
      id: row.id,
      kind: 'emergency' as const,
      title: row.name,
      detail: row.kind === 'contact' ? row.role || 'Emergency contact' : row.where,
      date: '',
      path: '/emergency',
      state: null,
      fields: [
        row.name,
        ...(row.kind === 'contact' ? [row.role, row.phone, 'contact'] : [row.where]),
        'emergency',
      ],
    })),
    {
      id: 'emergency-summary',
      kind: 'emergency' as const,
      title: 'Emergency summary',
      detail: "What the family needs if someone can't be reached",
      date: '',
      path: '/emergency',
      state: null,
      fields: ['emergency summary nominee contacts papers will'],
    },
  ];

  const matches = candidates
    .filter((row) => kind === 'all' || row.kind === kind)
    .filter((row) => {
      const text = row.fields.map(normalize).join(' ');
      return terms.every((term) => text.includes(term));
    })
    .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));

  return {
    total: matches.length,
    results: matches.slice(0, SEARCH_LIMIT) as SearchResult[],
  };
}
