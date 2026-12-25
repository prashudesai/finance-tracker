import { z } from 'zod';
import { isValidDate, isValidMonth } from '../domain/calendar';

const id = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const date = z.string().refine(isValidDate, 'Enter a valid date.');
const month = z.string().refine(isValidMonth, 'Enter a valid month.');
const number = z.number({ error: 'Enter a number.' }).finite();
const money = number.nonnegative('Enter zero or more.').max(1e12, 'That amount is too large.');
const positiveMoney = number
  .positive('Enter an amount above zero.')
  .max(1e12, 'That amount is too large.');
const name = z
  .string()
  .trim()
  .min(1, 'This field is required.')
  .max(100, 'Use 100 characters or fewer.');
const notes = z.string().max(500, 'Use 500 characters or fewer.');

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
   * Paid into the household's bank account, as a personal loan usually is, so the bank check
   * counts it and its top-ups as money in. Left out when it went to a builder or dealer.
   */
  toBank: z.boolean().optional(),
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

export const PMS_TYPE = 'Stallion PMS';

/**
 * Opening position only. Invested and current values are always derived from the
 * holding's contributions and valuations, so they cannot drift.
 */
export const PAYOUT_EVERY = ['month', 'quarter', 'half-year', 'year'] as const;
export type PayoutEvery = (typeof PAYOUT_EVERY)[number];
/** Payouts with no schedule, recorded as they arrive, such as each cow's lactation share. */
export const IRREGULAR = 'irregular';

export const holdingSchema = z.object({
  id,
  kind: z.enum(['investment', 'pf', 'ppf', 'nps']),
  /** Category, such as Mutual Funds. Retirement kinds use their own label. */
  type: name,
  name,
  member: name,
  date,
  openingInvested: money,
  openingValue: money,
  /** Annual interest for fixed-return holdings. */
  rate: number.nonnegative('Enter zero or more.').optional(),
  monthly: money.default(0),
  /** PF splits the monthly amount; the EPS share goes to the pension balance. */
  employee: money.optional(),
  employer: money.optional(),
  epsMonthly: money.optional(),
  epsOpening: money.optional(),
  autoContribute: z.boolean().default(false),
  /** First scheduled contribution. Its day anchors later months. */
  autoStart: date.optional(),
  notes: notes.optional(),
  /** PF account number. */
  uan: z.string().max(40).optional(),
  /** NPS scheme, such as Active Choice. */
  scheme: z.string().max(60).optional(),
  /**
   * Interest or profit paid out to the bank rather than added to the value, as with a payout
   * FD, a bond's coupon or a profit share: how often, the first payout's date, and each
   * payout's amount when it's fixed.
   */
  payout: z
    .object({
      every: z.enum([...PAYOUT_EVERY, IRREGULAR]),
      /** Left out when it varies, such as a profit share; each payout's amount is asked for. */
      amount: positiveMoney.optional(),
      start: date,
      /**
       * How much a fixed payout rises each year from its start, as a percentage, such as a
       * rent that goes up 5% a year. Left out when it stays the same.
       */
      rise: number.gt(0, 'Enter more than zero.').max(50, 'Enter 50 or less.').optional(),
      /**
       * For payouts that come as they come: roughly how many months each unit takes between
       * payouts, such as 20 for a cow's lactation, to estimate a monthly average.
       */
      cycle: z.number().int().min(1).max(120).optional(),
    })
    .optional(),
  /**
   * Units that each pay out on their own, such as 28 cows, with what they're called. A payout
   * as they come is then expected per unit.
   */
  units: z
    .object({
      count: z.number().int().min(1, 'Enter at least one.').max(100_000),
      name: z.string().trim().min(1).max(30),
    })
    .optional(),
  /**
   * When the principal comes back, as with a deposit, a bond or a lease. Payouts stop after it,
   * and it's a reminder to record the money received.
   */
  maturity: date.optional(),
  /**
   * The opening amount was paid from the household's bank account on the start date, as with
   * a new FD, so the bank check counts it as invested. Left out for investments that were
   * already held, or paid for another way.
   */
  fromBank: z.boolean().optional(),
  /** Who receives it if its owner dies, as registered with the bank, fund or employer. */
  nominee: z.string().trim().max(100, 'Use 100 characters or fewer.').optional(),
  /**
   * The mutual fund or ETF whose published price values this holding: its AMFI scheme code, and
   * the units held at the end of `asOf`. Units bought later come from the contributions.
   */
  fund: z
    .object({
      code: z.number().int().positive().max(99_999_999),
      name: z.string().trim().min(1).max(200),
      units: z.number().finite().positive('Enter the units you hold.').max(1e12),
      asOf: date,
    })
    .optional(),
});
export type Holding = z.infer<typeof holdingSchema>;

export const contributionSchema = z.object({
  id,
  holdingId: id,
  date,
  amount: money,
  epsAmount: money.optional(),
  automatic: z.boolean().default(false),
  /** A removed scheduled contribution, kept so the schedule does not post it again. */
  skipped: z.boolean().optional(),
  /** Checked against a statement. */
  confirmed: z.boolean().optional(),
  /**
   * Value checks dated on or after it that didn't include it, moved by its amount when it was
   * saved. Deleting it moves them back.
   */
  shifted: z.array(id).max(400).optional(),
});
export type Contribution = z.infer<typeof contributionSchema>;

export const valuationSchema = z.object({
  id,
  holdingId: id,
  date,
  value: money,
});
export type Valuation = z.infer<typeof valuationSchema>;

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

/**
 * Money taken out of an investment. Its value afterwards is saved as a valuation on the
 * same date, so the invested amount and booked profit can be worked out by average cost.
 */
export const withdrawalSchema = z.object({
  id,
  holdingId: id,
  date,
  amount: positiveMoney,
  /** The valuation saved with it, removed along with it. */
  valuationId: id.optional(),
  /**
   * Value checks dated on or after it that didn't include it, moved by its amount when it was
   * saved. Deleting it moves them back.
   */
  shifted: z.array(id).max(400).optional(),
});
export type Withdrawal = z.infer<typeof withdrawalSchema>;

/** Annual PF or PPF interest. Each account has at most one per financial year. */
export const interestCreditSchema = z.object({
  id,
  holdingId: id,
  financialYearStartYear: z.number().int().min(1900).max(2200),
  creditedDate: date,
  amount: money,
  /**
   * Value checks dated on or after it that didn't include it, moved by its amount when it was
   * saved. Deleting it moves them back.
   */
  shifted: z.array(id).max(400).optional(),
});
export type InterestCredit = z.infer<typeof interestCreditSchema>;

/**
 * Interest paid out by a holding on one date. Its id is fixed per holding and payout month,
 * so the schedule never asks twice. Received payouts are also saved as income, `incomeId`.
 */
export const payoutSchema = z.object({
  id,
  holdingId: id,
  date,
  amount: money,
  incomeId: id.optional(),
  /** How many of the holding's units this payout was for, such as 2 cows. */
  units: z.number().int().min(1).max(100_000).optional(),
  /** Not received, kept so the schedule doesn't ask for it again. */
  skipped: z.boolean().optional(),
});
export type Payout = z.infer<typeof payoutSchema>;

/** A correction to a PF account's EPS balance. Signed, as it can go either way. */
export const epsUpdateSchema = z.object({
  id,
  holdingId: id,
  date,
  amount: number,
});
export type EpsUpdate = z.infer<typeof epsUpdateSchema>;

export const gratuityAccountSchema = z.object({
  id,
  member: name,
  /** Date of joining. */
  date,
  basicSalary: money,
});
export type GratuityAccount = z.infer<typeof gratuityAccountSchema>;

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

export const SCENARIOS = ['stress', 'base', 'optimistic'] as const;
export type Scenario = (typeof SCENARIOS)[number];

const scenarioRates = z.object({
  stress: z.number().optional(),
  base: z.number().optional(),
  optimistic: z.number().optional(),
});

const textList = z.array(z.string().trim().min(1).max(60)).default([]);

export const TRACKER_SETTINGS_ID = 'tracker';

/** A month someone has reviewed, and what its figures were at the time. */
export const monthReviewSchema = z.object({
  id,
  month,
  signature: z.string().max(1000),
  reviewedAt: date,
});
export type MonthReview = z.infer<typeof monthReviewSchema>;

/** One document of household preferences. */
export const trackerSettingsSchema = z.object({
  id,
  familyMembers: textList,
  incomeSources: textList,
  /** Income sources counted as salary. Empty means any whose name mentions salary or pay. */
  salarySources: textList,
  expenseCategories: textList,
  debtTypes: textList,
  investmentTypes: textList,
  /** Growth behaviour of custom investment types. */
  growthTypes: z.record(z.string(), z.enum(['market', 'fixed', 'no-return'])).default({}),
  projectionYears: z.number().int().min(1).max(40).default(5),
  includeMonthlyContributions: z.boolean().default(true),
  includeGratuity: z.boolean().default(true),
  /** Money in the bank counts in net worth; off when a savings account is tracked as a holding. */
  bankInNetWorth: z.boolean().default(true),
  excludedContributions: textList,
  stepUps: z.record(z.string(), z.number()).default({}),
  returns: z.record(z.string(), scenarioRates).default({}),
  projectionMonthly: z.record(z.string(), z.number()).default({}),
  onboardingDone: z.boolean().default(false),
  /** Home's reminder of what setup left out was put away. */
  setupHidden: z.boolean().default(false),
  /** Uploaded profile photos, small enough to keep here, by email address. */
  photos: z.record(z.string(), z.string().max(60_000)).default({}),
  backupReminderDays: z.number().int().min(0).max(365).default(30),
  lastBackupOn: z.string().optional(),
  goal: z
    .object({
      years: z.number().int().min(1).max(40),
      inflation: z.number().min(0).max(30),
      target: z.number().nonnegative(),
    })
    .default({ years: 5, inflation: 6, target: 0 }),
  /** The retirement planner's assumptions. Spending and the fund are read from records. */
  retirement: z
    .object({
      /** Ages follow from these dates, so they never go out of date. */
      birthDate: date,
      retireDate: date,
      untilAge: z.number().int().min(19).max(110),
      inflation: z.number().min(0).max(30),
      growthBefore: z.number().min(0).max(30),
      growthAfter: z.number().min(0).max(30),
      stepUp: z.number().min(0).max(50),
      /** Whether savings contributions continue until retirement. */
      contributions: z.boolean(),
      /** Retirement accounts only (PF, PPF, NPS), or every investment. */
      fund: z.enum(['all', 'retirement']),
      /** A monthly spend to plan with, in place of the recorded average. */
      monthlyExpense: z.number().nonnegative().optional(),
      /** One growth rate after retiring, or each investment set on its own. */
      afterMode: z.enum(['simple', 'each']).optional(),
      /**
       * After retiring, by investment group (PF, PPF, NPS, or one holding's id). Growth and
       * payout are yearly percentages of the value; an income investment keeps its value.
       */
      after: z
        .record(
          z.string(),
          z.object({
            behaviour: z.enum(['growth', 'income', 'both']),
            growth: z.number().min(0).max(30),
            payout: z.number().min(0).max(30),
            /** A fixed payout in rupees, paid each month, quarter or year, in place of `payout`. */
            payoutFixed: z
              .object({
                amount: z.number().positive().max(10_00_00_000),
                every: z.enum(['month', 'quarter', 'year']),
              })
              .optional(),
            /** Whether it can be drawn on once the rest is spent. */
            sellable: z.boolean(),
            /** At retirement, a share moved into an income investment paying `payout` a year. */
            move: z
              .object({ share: z.number().gt(0).max(1), payout: z.number().min(0).max(30) })
              .optional(),
          }),
        )
        .optional(),
    })
    .optional(),
});
export type TrackerSettings = z.infer<typeof trackerSettingsSchema>;

export const defaultSettings = (): TrackerSettings =>
  trackerSettingsSchema.parse({ id: TRACKER_SETTINGS_ID });
