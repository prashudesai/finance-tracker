import type { TrackerData } from '../data/repository';
import { categoryOf } from './analytics/positions';
import { isEmi } from './analytics/repayments';
import { POLICY_KIND_LABELS } from './insurance';
import { PAGES, type PageResult } from './searchPages';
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

const MONTH_NAMES = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

/** "nov", "sept" or "november" as 11, 9 and 11, or null for any other word. */
function monthNumber(word: string) {
  if (word.length < 3) return null;
  const index = MONTH_NAMES.findIndex((name) => name.startsWith(word));
  return index === -1 ? null : index + 1;
}

/** The parts of a date someone typed. Any left out can be anything. */
interface TypedDate {
  year?: number;
  month: number;
  day?: number;
}

/** One thing to look for: words that must all be there, or a date they could spell out. */
interface Term {
  words: string[];
  dates: TypedDate[];
}

const YEAR = /^(19|20)\d\d$/;
const TWO_DIGITS = /^\d\d$/;
const DAY = /^(0?[1-9]|[12]\d|3[01])(st|nd|rd|th)?$/;
const SLASHED = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/;
const fullYear = (text: string) => (text.length === 2 ? 2000 : 0) + Number(text);

/** The date the first words spell out, such as "5 nov 2026", "nov 5" or "05/11/2026". */
function typedDate(words: string[]): Term | null {
  const [first = '', second = '', third = ''] = words;
  const slashed = SLASHED.exec(first);
  if (slashed) {
    // Day first, as dates are written in India.
    const [, day, month, year = ''] = slashed;
    return {
      words: [first],
      dates: [{ year: fullYear(year), month: Number(month), day: Number(day) }],
    };
  }

  const after = monthNumber(second);
  if (DAY.test(first) && after !== null) {
    const date = { month: after, day: parseInt(first, 10) };
    return YEAR.test(third) || TWO_DIGITS.test(third)
      ? { words: [first, second, third], dates: [{ ...date, year: fullYear(third) }] }
      : { words: [first, second], dates: [date] };
  }

  const month = monthNumber(first);
  if (month === null) return null;
  if (YEAR.test(second)) {
    return { words: [first, second], dates: [{ month, year: fullYear(second) }] };
  }
  const day = DAY.test(second) ? parseInt(second, 10) : null;
  if (day !== null && YEAR.test(third)) {
    return { words: [first, second, third], dates: [{ month, day, year: fullYear(third) }] };
  }
  // "nov 26" is the 26th of any November, or November 2026.
  const dates = [
    ...(day === null ? [] : [{ month, day }]),
    ...(TWO_DIGITS.test(second) ? [{ month, year: fullYear(second) }] : []),
  ];
  return dates.length > 0
    ? { words: [first, second], dates }
    : { words: [first], dates: [{ month }] };
}

/** Splits a search into terms, keeping the words of a date together. */
function searchTerms(query: string) {
  let words = normalize(query).split(/\s+/).filter(Boolean);
  const terms: Term[] = [];
  while (words.length > 0) {
    const term = typedDate(words) ?? { words: words.slice(0, 1), dates: [] };
    terms.push(term);
    words = words.slice(term.words.length);
  }
  return terms;
}

const onDate = (date: string, typed: TypedDate) =>
  Number(date.slice(5, 7)) === typed.month &&
  (typed.year === undefined || Number(date.slice(0, 4)) === typed.year) &&
  (typed.day === undefined || Number(date.slice(8, 10)) === typed.day);

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;

/** Whether a word in the text begins with this, so "car" finds Car but not Healthcare. */
function startsWord(text: string, word: string) {
  for (let at = text.indexOf(word); at !== -1; at = text.indexOf(word, at + 1)) {
    if (at === 0 || !LETTER_OR_DIGIT.test(text.charAt(at - 1))) return true;
  }
  return false;
}

const PAGE_LIMIT = 3;

/** The screens these words name, those named by their title first. */
function searchPages(terms: Term[], kind: SearchKind): PageResult[] {
  const words = terms.flatMap((term) => term.words);
  const within = (text: string) => words.every((word) => startsWord(normalize(text), word));
  return PAGES.filter((page) => kind === 'all' || page.kind === kind)
    .filter((page) => within(`${page.title} ${page.words}`))
    .sort((a, b) => Number(within(b.title)) - Number(within(a.title)))
    .slice(0, PAGE_LIMIT);
}

/**
 * Every search term must match. Results are newest first, capped, with the full count, and the
 * pages the words name.
 */
export function searchRecords(data: TrackerData, query: string, kind: SearchKind, today: string) {
  if (normalize(query).length < MIN_QUERY_LENGTH) return { total: 0, results: [], pages: [] };
  const terms = searchTerms(query);
  const pages = searchPages(terms, kind);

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
  ];

  const rows = candidates
    .filter((row) => kind === 'all' || row.kind === kind)
    .map((row) => ({ row, text: row.fields.map(normalize).join(' ') }));
  const matching = (has: (text: string, word: string) => boolean) =>
    rows
      .filter(({ row, text }) =>
        terms.every(
          ({ words, dates }) =>
            dates.some((date) => onDate(row.date, date)) || words.every((word) => has(text, word)),
        ),
      )
      .map(({ row }) => row)
      .sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));

  // The middle of a word counts only when nothing begins with it, as for a policy's last digits.
  const whole = matching(startsWord);
  const matches =
    whole.length > 0 || pages.length > 0 ? whole : matching((text, word) => text.includes(word));

  return {
    total: matches.length,
    results: matches.slice(0, SEARCH_LIMIT) as SearchResult[],
    pages,
  };
}
