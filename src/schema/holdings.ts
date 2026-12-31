import { z } from 'zod';
import { date, id, money, month, name, notes, number, positiveMoney } from './fields';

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
  /**
   * Months whose opening bank balance, typed in for after it, didn't include it, so it was
   * raised by its amount. Deleting it lowers them again. Empty when they're right as typed, and
   * missing when it hasn't been settled, as with a balance typed in since.
   */
  raised: z.array(month).max(400).optional(),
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
