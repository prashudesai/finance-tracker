import { z } from 'zod';
import { date, id } from './fields';

export const SCENARIOS = ['stress', 'base', 'optimistic'] as const;

export type Scenario = (typeof SCENARIOS)[number];

const scenarioRates = z.object({
  stress: z.number().optional(),
  base: z.number().optional(),
  optimistic: z.number().optional(),
});

const textList = z.array(z.string().trim().min(1).max(60)).default([]);

export const TRACKER_SETTINGS_ID = 'tracker';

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
