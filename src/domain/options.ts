import type { Expense } from '../schema/records';
import type { Holding } from '../schema/holdings';
import type { TrackerSettings } from '../schema/settings';
import { PMS_TYPE } from '../schema/holdings';
import { addMonths } from './calendar';

export const INCOME_SOURCES = ['Salary', 'Bonus', 'Investments', 'Rental Income', 'Other'];
export const EXPENSE_CATEGORIES = [
  'Healthcare',
  'Entertainment',
  'Insurance',
  'Maintenance',
  'House Rent',
  'Vacation',
  'Education',
  'EMI Payment',
  'Other',
];
export const DEBT_TYPES = [
  'Home Loan',
  'Personal Loan',
  'Vehicle Loan',
  'Credit Card',
  'Gold Loan',
  'Gold Loan OD',
  'Other',
];
export const INVESTMENT_TYPES = ['Mutual Funds', 'Bonds', 'Fixed Deposits'];
export const NPS_SCHEMES = [
  'Active Choice Pension Fund',
  'Auto Choice Pension Fund',
  'Aggressive Tier I',
  'Aggressive Tier II',
  'Other',
];

export const EXPENSE_SUBCATEGORIES: Record<string, string[]> = {
  Insurance: ['Term insurance', 'Health insurance', 'Car insurance', 'Bike insurance', 'Any other'],
  Maintenance: ['Car', 'Bike', 'House', 'Any other'],
};

/** These categories usually repeat yearly, so the form starts them as annual. */
export const ANNUAL_BY_DEFAULT = ['Insurance', 'Maintenance', 'Vacation'];

const merged = (defaults: string[], custom: string[]) => [...new Set([...defaults, ...custom])];

/** `holdings` brings back the PMS type for a household that has one; others aren't offered it. */
export const optionLists = (
  settings: TrackerSettings,
  holdings: readonly Pick<Holding, 'type'>[] = [],
) => ({
  incomeSources: merged(INCOME_SOURCES, settings.incomeSources),
  expenseCategories: merged(EXPENSE_CATEGORIES, settings.expenseCategories),
  debtTypes: merged(DEBT_TYPES, settings.debtTypes),
  investmentTypes: merged(
    holdings.some((row) => row.type === PMS_TYPE)
      ? [...INVESTMENT_TYPES, PMS_TYPE]
      : INVESTMENT_TYPES,
    settings.investmentTypes,
  ),
  familyMembers: settings.familyMembers,
});

/**
 * Adds a name to the family list. A list of one offers no choice, so the first name added
 * brings the account holder's first name with it.
 */
export function addFamilyName(names: string[], name: string, accountName: string) {
  const value = name.trim();
  const same = (other: string) => other.toLowerCase() === value.toLowerCase();
  if (!value || names.some(same)) return names;
  const own = accountName.trim().split(/\s+/)[0] ?? '';
  const addOwn = names.length === 0 && own !== '' && !own.includes('@') && !same(own);
  return [...(addOwn ? [own] : []), ...names, value];
}

/** How far back a category's use counts towards being offered first. */
const RECENT_MONTHS = 12;

/**
 * The categories entered most in the past year, most used first and the latest used first among
 * equals. Entries a schedule added don't count, as nobody picks a category for those. Only the
 * categories in `choices` are offered.
 */
export function frequentCategories(
  expenses: Pick<Expense, 'category' | 'date' | 'recurringMonth'>[],
  choices: string[],
  today: string,
  limit = 5,
) {
  const since = addMonths(today, -RECENT_MONTHS);
  const used = new Map<string, { count: number; latest: string }>();
  for (const { category, date, recurringMonth } of expenses) {
    if (recurringMonth || date < since || date > today || !choices.includes(category)) continue;
    const row = used.get(category) ?? { count: 0, latest: '' };
    used.set(category, {
      count: row.count + 1,
      latest: date > row.latest ? date : row.latest,
    });
  }
  return [...used]
    .sort(([, a], [, b]) => b.count - a.count || b.latest.localeCompare(a.latest))
    .slice(0, limit)
    .map(([category]) => category);
}
