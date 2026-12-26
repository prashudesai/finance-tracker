import type { TrackerData } from '../data/repository';
import type { Budget, BudgetLine, Expense, Policy } from '../schema/records';
import { isAnyHouseExpense } from './analytics/houseExpense';
import { isEmi } from './analytics/repayments';
import { budgetId, lineYearly } from './budget';
import { previousMonth, roundMoney } from './calendar';
import { INSURANCE_CATEGORY, PREMIUM_MONTHS, yearlyPremium } from './insurance';
import { amountAt } from './recurring';

/**
 * A first plan for a year, filled in from what's already recorded: insurance from policies,
 * regular payments from their schedules, and the rest from the last twelve months of spending.
 * Every category with spending gets a line, so nothing recorded is left out of the plan.
 */

type Schedule = Pick<BudgetLine, 'every' | 'months' | 'amount'>;

interface Starter {
  name: string;
  group: BudgetLine['group'];
  every: BudgetLine['every'];
  months: number[];
  /** Categories that likely hold its spending, first match wins. */
  categories: string[];
  /** Set when it shares its category with other lines: only this subcategory is its own. */
  subcategory?: string;
  /** An insurance line gives way to the policies of its kind. */
  policy?: Policy['kind'];
  /** Named after the category it's matched to, such as Utilities. */
  namedByCategory?: boolean;
}

const insurance = (name: string, policy: Policy['kind'], month: number): Starter => ({
  name,
  group: 'insurance',
  every: 'months',
  months: [month],
  categories: [INSURANCE_CATEGORY],
  subcategory: name,
  policy,
});

const STARTERS: Starter[] = [
  { name: 'Rent', group: 'home', every: 'month', months: [], categories: ['House Rent', 'Rent'] },
  { name: 'Groceries', group: 'home', every: 'month', months: [], categories: ['Groceries'] },
  {
    name: 'Internet',
    group: 'home',
    every: 'month',
    months: [],
    categories: ['Internet', 'Utilities', 'Bills'],
    namedByCategory: true,
  },
  insurance('Term insurance', 'life', 6),
  insurance('Health insurance', 'health', 8),
  insurance('Car insurance', 'car', 12),
  insurance('Bike insurance', 'bike', 5),
  {
    name: 'Health management',
    group: 'health',
    every: 'month',
    months: [],
    categories: ['Healthcare', 'Health'],
  },
  { name: 'Gym', group: 'health', every: 'month', months: [], categories: ['Gym', 'Fitness'] },
  {
    name: 'Car service',
    group: 'vehicles',
    every: 'months',
    months: [1],
    categories: ['Maintenance'],
    subcategory: 'Car',
  },
  {
    name: 'Bike service',
    group: 'vehicles',
    every: 'months',
    months: [7],
    categories: ['Maintenance'],
    subcategory: 'Bike',
  },
  {
    name: 'Vacation',
    group: 'lifestyle',
    every: 'once',
    months: [12],
    categories: ['Vacation', 'Travel'],
  },
];
const SCHOOL = ['Education', 'School fees', 'School'];
/** The line for school spending until the number of kids is set, when each kid gets their own. */
const SCHOOL_LINE = 'school';

/** Where a category the usual lines don't cover belongs, by the words in its name. */
const GROUP_WORDS: [BudgetLine['group'], RegExp][] = [
  ['kids', /educat|school|tuition|kid|child|baby/i],
  ['health', /health|medic|doctor|gym|fitness/i],
  ['vehicles', /transport|fuel|petrol|diesel|vehicle|parking|\bcar\b|\bbike\b/i],
  [
    'home',
    /rent|grocer|utilit|bill|electric|water|gas|internet|phone|maid|maintenance|house|home/i,
  ],
  [
    'lifestyle',
    /dining|restaurant|food|entertain|shopping|vacation|travel|gift|subscription|cloth/i,
  ],
];
const groupFor = (category: string): BudgetLine['group'] =>
  category.toLowerCase() === INSURANCE_CATEGORY.toLowerCase()
    ? 'insurance'
    : (GROUP_WORDS.find(([, words]) => words.test(category))?.[0] ?? 'other');

/** Categories with their own line, largest first; smaller ones share a single line. */
const OWN_LINES = 10;
/** Spending below this a month isn't worth a line. */
const SMALLEST = 100;
/** Most categories one line can count. */
const MOST_CATEGORIES = 30;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const round = (value: number) => Math.round(value / 100) * 100;
const calendarMonth = (month: string) => Number(month.slice(5, 7));
/** Months as a financial year runs, April first. */
const inYearOrder = (months: number[]) => months.sort((a, b) => ((a + 8) % 12) - ((b + 8) % 12));
const total = (rows: Expense[]) => rows.reduce((sum, row) => sum + row.amount, 0);

/** Spending over the twelve complete months before today, and how many of them have any. */
function lastYear(data: TrackerData, today: string) {
  const last = previousMonth(today.slice(0, 7));
  let first = last;
  for (let step = 1; step < 12; step++) first = previousMonth(first);
  const rows = data.expenses.filter((row) => {
    const month = row.date.slice(0, 7);
    return month >= first && month <= last && !isEmi(row) && !isAnyHouseExpense(row);
  });
  return { rows, tracked: new Set(rows.map((row) => row.date.slice(0, 7))).size };
}

/** What's paid on a monthly schedule now in a category, or in one of its subcategories. */
function regularPayments(data: TrackerData, today: string) {
  const month = today.slice(0, 7);
  const rules = data.recurringRules.flatMap((rule) =>
    rule.kind === 'expense' &&
    !rule.paused &&
    !rule.archived &&
    (!rule.endMonth || rule.endMonth >= month)
      ? [{ rule, amount: amountAt(rule, month) ?? 0 }]
      : [],
  );
  return {
    categories: rules.map(({ rule }) => rule.category),
    monthly: (category: string, takes: (subcategory: string) => boolean = () => true) =>
      rules
        .filter(({ rule }) => same(rule.category, category) && takes(rule.subcategory))
        .reduce((sum, { amount }) => sum + amount, 0),
  };
}

/** Payments made now and then, planned for the months they were made in. */
function paidInMonths(rows: Expense[]): Schedule {
  const months = [...new Set(rows.map((row) => row.date.slice(0, 7)))];
  return {
    every: 'months',
    months: inYearOrder(months.map(calendarMonth)),
    amount: round(total(rows) / Math.max(1, months.length)),
  };
}

/** The months a premium falls due in, from the next one. */
function premiumMonths(policy: Policy) {
  const step = PREMIUM_MONTHS[policy.every];
  if (step === null || step === 1 || !policy.renewsOn) return [];
  const start = calendarMonth(policy.renewsOn);
  return inYearOrder(
    Array.from({ length: 12 / step }, (_, index) => ((start - 1 + index * step) % 12) + 1),
  );
}

/** "Car" is a policy here but a vehicle anywhere else, so a line says it's insurance. */
const policyLineName = ({ name }: Policy) =>
  (/insur|policy|cover|plan/i.test(name) ? name : `${name} insurance`).slice(0, 100);

interface Suggested {
  line: BudgetLine;
  /** The kind of policy it's for, and whether it came from a recorded policy. */
  policy?: Policy['kind'];
}

function suggestedLines(data: TrackerData, today: string, known: string[]): Suggested[] {
  const { rows, tracked } = lastYear(data, today);
  const regular = regularPayments(data, today);
  const available = [
    ...new Set([...rows.map((row) => row.category), ...regular.categories, ...known]),
  ];
  const match = (names: string[]) =>
    names.flatMap((name) => available.filter((have) => same(have, name)))[0] ?? '';
  const spentIn = (category: string) => rows.filter((row) => same(row.category, category));
  const lines: Suggested[] = [];
  const add = (
    line: Omit<BudgetLine, 'id'>,
    { id = `line-${lines.length}`, policy }: { id?: string; policy?: Policy['kind'] } = {},
  ) => lines.push({ line: { id, ...line }, ...(policy ? { policy } : {}) });

  const insuranceCategory = match([INSURANCE_CATEGORY]);
  const addPolicies = (kinds: Policy['kind'][]) => {
    for (const policy of data.policies.filter(
      (row) => kinds.includes(row.kind) && yearlyPremium(row, today) > 0,
    )) {
      add(
        {
          name: policyLineName(policy),
          group: 'insurance',
          every: policy.every === 'month' ? 'month' : 'months',
          months: premiumMonths(policy),
          amount: roundMoney(policy.premium),
          categories: insuranceCategory ? [insuranceCategory] : [],
        },
        { policy: policy.kind },
      );
    }
  };

  for (const starter of STARTERS) {
    const { policy, subcategory } = starter;
    if (policy && data.policies.some((row) => row.kind === policy)) {
      addPolicies([policy]);
      continue;
    }
    const category = match(starter.categories);
    const own = spentIn(category).filter((row) => !subcategory || row.subcategory === subcategory);
    const scheduled = regular.monthly(category, (sub) => !subcategory || sub === subcategory);
    const usual: Schedule = { every: starter.every, months: starter.months, amount: 0 };
    let schedule = usual;
    if (starter.every === 'month') {
      const average = tracked > 0 ? total(own) / tracked : 0;
      schedule = { ...usual, amount: round(Math.max(average, scheduled)) };
    } else if (scheduled > 0) {
      schedule = { every: 'month', months: [], amount: round(scheduled) };
    } else if (own.length > 0) {
      const paid = paidInMonths(own);
      schedule =
        starter.every === 'once'
          ? {
              every: 'once',
              months: [calendarMonth(own.reduce((a, b) => (b.amount > a.amount ? b : a)).date)],
              amount: round(total(own)),
            }
          : paid;
    }
    add(
      {
        name: starter.namedByCategory && category ? category : starter.name,
        group: starter.group,
        ...schedule,
        categories: category ? [category] : [],
      },
      policy ? { policy } : {},
    );
  }
  addPolicies(['home', 'other']);

  // Categories no line above counts, or counts only in part.
  const whole = new Set(
    STARTERS.filter((row) => !row.subcategory).map((row) => match(row.categories).toLowerCase()),
  );
  const claimed = (category: string, subcategory: string) =>
    STARTERS.some(
      (row) =>
        row.subcategory === subcategory && same(match(row.categories), category) && category !== '',
    );
  const rest = [...new Map(available.map((name) => [name.toLowerCase(), name])).values()]
    .filter(
      (category) =>
        !whole.has(category.toLowerCase()) &&
        // Premiums are planned from the policies, however their payments were labelled.
        !(same(category, INSURANCE_CATEGORY) && data.policies.length > 0),
    )
    .map((category) => {
      const own = spentIn(category).filter((row) => !claimed(category, row.subcategory));
      const scheduled = regular.monthly(category, (sub) => !claimed(category, sub));
      const months = new Set(own.map((row) => row.date.slice(0, 7))).size;
      // Paid in most months, it's a monthly cost; otherwise it's planned for when it was paid.
      const schedule: Schedule =
        scheduled > 0 || months * 2 >= tracked
          ? {
              every: 'month',
              months: [],
              amount: round(Math.max(tracked > 0 ? total(own) / tracked : 0, scheduled)),
            }
          : paidInMonths(own);
      return { category, schedule, yearly: lineYearly({ ...schedule } as BudgetLine) };
    })
    .filter((row) => row.schedule.amount > 0 && row.yearly >= SMALLEST * 12)
    .sort((a, b) => b.yearly - a.yearly);
  const alone = rest.length > OWN_LINES + 1 ? rest.slice(0, OWN_LINES) : rest;
  for (const { category, schedule } of alone) {
    const school = SCHOOL.some((name) => same(name, category));
    add(
      { name: category, group: groupFor(category), ...schedule, categories: [category] },
      school && !lines.some(({ line }) => line.id === SCHOOL_LINE) ? { id: SCHOOL_LINE } : {},
    );
  }
  const small = rest.slice(alone.length, alone.length + MOST_CATEGORIES);
  if (small.length > 0) {
    add({
      name: 'Everything else',
      group: 'other',
      every: 'month',
      months: [],
      amount: round(small.reduce((sum, row) => sum + row.yearly, 0) / 12),
      categories: small.map((row) => row.category),
    });
  }
  return lines;
}

export function starterBudget(
  fy: number,
  data: TrackerData,
  today: string,
  known: string[],
): Budget {
  return {
    id: budgetId(fy),
    fy,
    kids: 0,
    lines: suggestedLines(data, today, known).map(({ line }) => line),
    income: 0,
  };
}

/** Words a saved insurance line's name would have for each kind of policy. */
const POLICY_WORDS: Record<Policy['kind'], RegExp> = {
  life: /life|term|lic\b/i,
  health: /health|medic/i,
  car: /car\b/i,
  bike: /bike|scooter|two.?wheeler/i,
  home: /home|house/i,
  other: /(?!)/,
};

/**
 * A saved plan with what it leaves out: a policy, or a category with regular payments or
 * spending. A line still at zero is filled in; amounts already set are never changed.
 */
export function withMissing(budget: Budget, data: TrackerData, today: string, known: string[]) {
  const lines = [...budget.lines];
  const names: string[] = [];
  const freeId = () => {
    let next = lines.length;
    while (lines.some((line) => line.id === `line-${next}`)) next++;
    return `line-${next}`;
  };
  const counts = (line: BudgetLine, categories: string[]) =>
    line.categories.some((name) => categories.some((other) => same(name, other)));

  // Each line stands for one policy, so a second policy of a kind isn't taken for the first.
  const spokenFor = new Set<string>();

  for (const { line, policy } of suggestedLines(data, today, known)) {
    if (line.amount <= 0) continue;
    const named = lines.filter((row) => same(row.name, line.name) && !spokenFor.has(row.id));
    const others = lines.filter((row) =>
      policy
        ? !spokenFor.has(row.id) &&
          row.group === 'insurance' &&
          (POLICY_WORDS[policy].test(row.name) ||
            (row.amount > 0 && Math.abs(lineYearly(row) - lineYearly(line)) < 1))
        : row.amount > 0 && counts(row, line.categories),
    );
    const alike = [...named, ...others];
    const planned = alike.find((row) => row.amount > 0);
    if (planned) {
      if (policy) spokenFor.add(planned.id);
      continue;
    }
    const empty = alike[0];
    const { every, months, amount } = line;
    const next = empty ? { ...empty, every, months, amount } : { ...line, id: freeId() };
    if (empty) lines[lines.indexOf(empty)] = next;
    else lines.push(next);
    if (policy) spokenFor.add(next.id);
    names.push(next.name);
  }
  return { budget: { ...budget, lines }, names };
}

/** A kid's school fees line, paid in April, July and December to start with. */
export const kidLine = (index: number, category: string): BudgetLine => ({
  id: `kid-${index}`,
  name: `Kid ${index} · school fees`,
  group: 'kids',
  amount: 0,
  every: 'months',
  months: [4, 7, 12],
  categories: category ? [category] : [],
});

/**
 * Sets the number of kids, adding or removing their school fees lines. School spending already
 * in a first plan is split between them, so it isn't counted twice.
 */
export function withKids(budget: Budget, kids: number, known: string[]): Budget {
  const category =
    SCHOOL.find((name) => known.some((have) => have.toLowerCase() === name.toLowerCase())) ?? '';
  const school = kids > 0 ? budget.lines.find((line) => line.id === SCHOOL_LINE) : undefined;
  const others = budget.lines.filter((line) => !line.id.startsWith('kid-') && line !== school);
  const newKid = (index: number): BudgetLine => {
    const line = kidLine(index, category);
    if (!school) return line;
    const { every, months, categories } = school;
    return { ...line, every, months, categories, amount: round(school.amount / kids) };
  };
  const kidLines = Array.from(
    { length: kids },
    (_, index) => budget.lines.find((line) => line.id === `kid-${index + 1}`) ?? newKid(index + 1),
  );
  const at = others.findIndex((line) => line.group !== 'home' && line.group !== 'insurance');
  const ordered =
    at === -1
      ? [...others, ...kidLines]
      : [...others.slice(0, at), ...kidLines, ...others.slice(at)];
  return { ...budget, kids, lines: ordered };
}
