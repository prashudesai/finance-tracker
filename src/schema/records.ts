import { z } from 'zod';
import { date, id, money, month, name, notes, number, positiveMoney } from './fields';

export const EMI_CATEGORY = 'EMI Payment';

export const loanChangeSchema = z.object({
  id,
  type: z.enum(['rate', 'topup', 'emi']),
  date,
  amount: positiveMoney.optional(),
  rate: number.nonnegative('Enter zero or more.').optional(),
  emi: money.optional(),
  repaymentChoice: z.enum(['tenure', 'emi', 'manual']).optional(),
  notes: notes.optional(),
  /** Whether a top-up was paid into the household's bank account. Missing follows the loan. */
  toBank: z.boolean().optional(),
  /** Months whose opening bank balance was raised by a top-up, as on the loan. */
  raised: z.array(month).max(400).optional(),
});

export type LoanChange = z.infer<typeof loanChangeSchema>;

/**
 * Opening terms and dated changes only. Balance, current rate, current EMI and
 * interest paid are always derived by the ledger, so they cannot drift.
 */
export const loanSchema = z.object({
  id,
  type: name,
  /** Blank means the loan isn't tied to one person. */
  member: z.string().max(100).default(''),
  date,
  principal: money,
  openingRate: number.nonnegative('Enter zero or more.'),
  openingEmi: money,
  principalPaidBeforeTracking: money.optional(),
  interestPaidBeforeTracking: money.optional(),
  firstEmiDate: date.optional(),
  emiDueDay: z.number().int().min(1).max(31).optional(),
  firstEmiExtraInterest: money.optional(),
  firstEmiInterestMethod: z.enum(['monthly', 'short-actual365']).optional(),
  dailyInterestBasis: z.boolean().optional(),
  changes: z.array(loanChangeSchema).max(500),
  notes: notes.optional(),
  /**
   * Bought something on EMI, such as a phone: its EMIs are spending. Otherwise, as for a home
   * or car loan, EMIs and part payments repay debt and aren't counted as spending.
   */
  lifestyle: z.boolean().optional(),
  /**
   * Paid into the household's bank account, as a gold or personal loan is, so it counts as
   * money in. False when it went to a builder or dealer, and missing when nobody has said.
   */
  toBank: z.boolean().optional(),
  /**
   * Months whose opening bank balance, typed in for after it, didn't include it, so it was
   * raised by the amount borrowed. Deleting the loan lowers them again. Empty when they're right
   * as typed, and missing when it hasn't been settled.
   */
  raised: z.array(month).max(400).optional(),
});

export type Loan = z.infer<typeof loanSchema>;

export const incomeSchema = z.object({
  id,
  date,
  member: name,
  source: name,
  amount: positiveMoney,
  notes: notes.optional(),
  recurringRuleId: id.optional(),
  recurringMonth: month.optional(),
});

export type Income = z.infer<typeof incomeSchema>;

export const expenseSchema = z.object({
  id,
  date,
  category: name,
  subcategory: z.string().max(100).default(''),
  /** Blank means the household. */
  member: z.string().max(100).optional(),
  amount: positiveMoney,
  isAnnual: z.boolean().default(false),
  notes: notes.optional(),
  loanId: id.optional(),
  repaymentType: z.enum(['emi', 'part-payment']).optional(),
  partPaymentAction: z.enum(['keep', 'reduce']).optional(),
  /** Bank statement correction: use `interestPaid` instead of the calculated interest. */
  interestOverride: z.boolean().optional(),
  interestPaid: money.optional(),
  /** Money the seller gave back, already taken off `amount`. What was paid is the two together. */
  refunds: z
    .array(z.object({ date, amount: positiveMoney }))
    .max(50)
    .optional(),
  recurringRuleId: id.optional(),
  recurringMonth: month.optional(),
});

export type Expense = z.infer<typeof expenseSchema>;

const amountChangeSchema = z.object({ month, amount: positiveMoney });

const recurringBase = {
  id,
  name,
  day: z.number().int().min(0).max(31),
  startMonth: month,
  endMonth: month.optional(),
  paused: z.boolean(),
  pausedFrom: month.optional(),
  archived: z.boolean().optional(),
};

export const recurringRuleSchema = z.discriminatedUnion('kind', [
  z.object({
    ...recurringBase,
    kind: z.literal('income'),
    member: name,
    source: name,
    amount: positiveMoney,
    amountChanges: z.array(amountChangeSchema).max(1000),
  }),
  z.object({
    ...recurringBase,
    kind: z.literal('expense'),
    category: name.refine((value) => value !== EMI_CATEGORY),
    subcategory: z.string().max(100),
    isAnnual: z.boolean(),
    amount: positiveMoney,
    amountChanges: z.array(amountChangeSchema).max(1000),
  }),
  z.object({ ...recurringBase, kind: z.literal('emi'), loanId: id }),
]);

export type RecurringRule = z.infer<typeof recurringRuleSchema>;

export const recurringOccurrenceSchema = z.object({
  ruleId: id,
  month,
  status: z.enum(['posted', 'matched', 'skipped']),
  recordId: id.optional(),
});

export type RecurringOccurrence = z.infer<typeof recurringOccurrenceSchema>;

export const monthlyBalanceSchema = z.object({
  month,
  startBalance: z.number().finite(),
});

export type MonthlyBalance = z.infer<typeof monthlyBalanceSchema>;

export const GOAL_KINDS = [
  'education',
  'house',
  'retirement',
  'wedding',
  'car',
  'emergency',
  'vacation',
  'portfolio',
  'custom',
] as const;

/** A share of one holding set aside for a goal, from just above 0 to 1. */
export const goalFundingSchema = z.object({
  holdingId: id,
  share: number.gt(0, 'Enter a share above zero.').max(1, 'Use 100% or less.'),
});

/**
 * Something the family is saving for. Only the plan is stored: progress, the future cost
 * and the monthly amount needed are always worked out from the funding holdings.
 */
export const goalSchema = z
  .object({
    id,
    kind: z.enum(GOAL_KINDS),
    name,
    /** In today's rupees. Inflation turns it into the amount needed on the date. */
    target: positiveMoney,
    /** A portfolio target may leave it out, to ask when it will be reached. */
    targetDate: date.optional(),
    /** What a portfolio target follows. Left out, net worth. */
    measure: z.enum(['netWorth', 'investments']).optional(),
    /** Blank means it's for the whole household. */
    member: z.string().max(100).default(''),
    /** Yearly, as a percentage. */
    inflation: number.min(0, 'Enter zero or more.').max(30, 'Use 30% or less.'),
    /** Yearly, as a percentage. Left out, it follows how far away the goal is. */
    expectedReturn: number.min(0, 'Enter zero or more.').max(30, 'Use 30% or less.').optional(),
    funding: z.array(goalFundingSchema).max(50).default([]),
    notes: notes.optional(),
  })
  .refine((goal) => goal.kind === 'portfolio' || goal.targetDate !== undefined, {
    message: 'Pick the date you need it by.',
    path: ['targetDate'],
  });

export type Goal = z.infer<typeof goalSchema>;

export type GoalKind = Goal['kind'];

export const POLICY_KINDS = ['life', 'health', 'car', 'bike', 'home', 'other'] as const;

/**
 * An insurance policy. Only its terms and next premium date are stored; whether it's due,
 * total cover and yearly cost are worked out. Cover isn't money owned, so net worth ignores it.
 */
export const policySchema = z
  .object({
    id,
    kind: z.enum(POLICY_KINDS),
    name,
    insurer: z.string().trim().max(100, 'Use 100 characters or fewer.').optional(),
    number: z.string().trim().max(60, 'Use 60 characters or fewer.').optional(),
    /** Who it covers. Empty means the household. */
    people: z.array(z.string().min(1).max(100)).max(30).default([]),
    nominee: z.string().trim().max(100, 'Use 100 characters or fewer.').optional(),
    /** Left out when it has no single amount. */
    cover: positiveMoney.optional(),
    /** One payment, however often it's paid. */
    premium: positiveMoney,
    every: z.enum(['month', 'quarter', 'half', 'year', 'once']),
    /** The next premium or renewal date, moved on each time it's marked as renewed. */
    renewsOn: date.optional(),
    /** When the cover itself ends, such as a term plan's last year. */
    endsOn: date.optional(),
    helpline: z.string().trim().max(60, 'Use 60 characters or fewer.').optional(),
    notes: notes.optional(),
  })
  .refine((policy) => policy.every === 'once' || policy.renewsOn !== undefined, {
    message: 'Pick the next renewal date.',
    path: ['renewsOn'],
  });

export type Policy = z.infer<typeof policySchema>;

const emergencyBase = {
  id,
  name,
  /** When it was added, so lists keep the order things were entered in. */
  addedAt: z.string().max(40),
};

/**
 * What the family would need that no other record holds: someone to call, or where something
 * is kept. Never a password or PIN; the form says so.
 */
export const emergencyNoteSchema = z.discriminatedUnion('kind', [
  z.object({
    ...emergencyBase,
    kind: z.literal('contact'),
    /** Who they are, such as an accountant. */
    role: z.string().trim().max(100, 'Use 100 characters or fewer.').optional(),
    phone: z
      .string()
      .trim()
      .max(40, 'Use 40 characters or fewer.')
      .refine((value) => value.replace(/\D/g, '').length >= 3, 'Enter a phone number.'),
  }),
  z.object({
    ...emergencyBase,
    kind: z.literal('place'),
    where: z
      .string()
      .trim()
      .min(1, "Say where it's kept.")
      .max(300, 'Use 300 characters or fewer.'),
  }),
]);

export type EmergencyNote = z.infer<typeof emergencyNoteSchema>;

export type EmergencyContact = Extract<EmergencyNote, { kind: 'contact' }>;

export type EmergencyPlace = Extract<EmergencyNote, { kind: 'place' }>;

export const BUDGET_GROUPS = [
  'home',
  'insurance',
  'kids',
  'health',
  'vehicles',
  'lifestyle',
  'other',
] as const;

/**
 * One line of a yearly budget. `amount` is one payment: a month's for monthly lines, and each
 * payment's for the rest. `months` are 1 to 12, the months it's paid in.
 */
/** Lines saved before a line could count several categories had one, as `category`. */
const oneCategoryToMany = (value: unknown) => {
  if (!value || typeof value !== 'object' || !('category' in value)) return value;
  if ((value as { categories?: unknown }).categories !== undefined) return value;
  const { category, ...rest } = value as Record<string, unknown>;
  return { ...rest, categories: typeof category === 'string' && category ? [category] : [] };
};

export const budgetLineSchema = z.preprocess(
  oneCategoryToMany,
  z.object({
    id,
    name,
    group: z.enum(BUDGET_GROUPS),
    amount: money,
    every: z.enum(['month', 'months', 'once']),
    months: z.array(z.number().int().min(1).max(12)).max(12).default([]),
    /** Expense categories whose spending counts against this line, to match plan with actual. */
    categories: z.array(z.string().min(1).max(100)).max(30).default([]),
  }),
);

export type BudgetLine = z.infer<typeof budgetLineSchema>;

/**
 * A financial year's spending plan, one per year, `fy-<start year>`. Only the plan is stored;
 * what was spent against it is always worked out from expenses.
 */
export const budgetSchema = z.object({
  id,
  /** The year the financial year starts in. */
  fy: z.number().int().min(2000).max(2200),
  kids: z.number().int().min(0).max(4).default(0),
  lines: z.array(budgetLineSchema).max(200).default([]),
  /** The income the family plans on for the year, or 0 when not given. */
  income: money.default(0),
});

export type Budget = z.infer<typeof budgetSchema>;

export const projectionAdjustmentSchema = z.object({
  id,
  category: name,
  date,
  type: z.enum(['add', 'withdraw']),
  amount: positiveMoney,
  notes: notes.optional(),
});

export type ProjectionAdjustment = z.infer<typeof projectionAdjustmentSchema>;

/** One saved change, with enough detail to show it and undo it. */
export const changeRecordSchema = z.object({
  id,
  at: z.string(),
  actor: z.string().max(200),
  summary: z.string().max(200),
  count: z.number().int().nonnegative(),
  entries: z
    .array(
      z.object({
        collection: z.string(),
        docId: z.string(),
        before: z.unknown(),
        after: z.unknown(),
      }),
    )
    .max(50),
  undone: z.boolean().default(false),
});

export type ChangeRecord = z.infer<typeof changeRecordSchema>;

/** A month someone has reviewed, and what its figures were at the time. */
export const monthReviewSchema = z.object({
  id,
  month,
  signature: z.string().max(1000),
  reviewedAt: date,
});

export type MonthReview = z.infer<typeof monthReviewSchema>;
