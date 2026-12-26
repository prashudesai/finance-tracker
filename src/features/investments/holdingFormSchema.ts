import { z } from 'zod';
import { isValidDate } from '../../domain/calendar';
import { IRREGULAR, PAYOUT_EVERY } from '../../schema/holdings';

const amount = z.number({ error: 'Enter a number.' }).nonnegative('Enter zero or more.');

const optionalAmount = z.preprocess(
  (value) => (value === '' || Number.isNaN(value) ? undefined : value),
  amount.optional(),
);

export const formSchema = z.object({
  type: z.string().trim().min(1, 'This field is required.'),
  name: z.string().trim().max(100),
  member: z.string().trim().min(1, 'This field is required.').max(100),
  date: z.string().refine(isValidDate, 'Enter a valid date.'),
  openingInvested: optionalAmount,
  openingValue: amount,
  rate: optionalAmount,
  monthly: optionalAmount,
  employee: optionalAmount,
  employer: optionalAmount,
  epsMonthly: optionalAmount,
  epsOpening: optionalAmount,
  autoContribute: z.boolean(),
  fromBank: z.boolean(),
  autoStart: z.string(),
  uan: z.string().max(40),
  scheme: z.string().max(60),
  nominee: z.string().trim().max(100, 'Use 100 characters or fewer.'),
  notes: z.string().max(500, 'Use 500 characters or fewer.'),
  payoutEvery: z.enum(['none', ...PAYOUT_EVERY, IRREGULAR]),
  payoutAmount: optionalAmount,
  payoutVaries: z.boolean(),
  payoutStart: z.string(),
  payoutRise: z.preprocess(
    (value) => (value === '' || Number.isNaN(value) ? undefined : value),
    z
      .number({ error: 'Enter a number.' })
      .gt(0, 'Enter more than zero, or leave it blank.')
      .max(50, 'Enter 50 or less.')
      .optional(),
  ),
  maturity: z.string().refine((value) => value === '' || isValidDate(value), 'Enter a valid date.'),
  unitCount: z.preprocess(
    (value) => (value === '' || Number.isNaN(value) ? undefined : value),
    z
      .number({ error: 'Enter a number.' })
      .int('Enter a whole number.')
      .min(1, 'Enter at least one, or leave it blank.')
      .max(100_000)
      .optional(),
  ),
  unitName: z.string().trim().max(30),
  payoutCycle: z.preprocess(
    (value) => (value === '' || Number.isNaN(value) ? undefined : value),
    z
      .number({ error: 'Enter a number.' })
      .int('Enter whole months.')
      .min(1, 'Enter at least one month.')
      .max(120, 'Enter 120 months or fewer.')
      .optional(),
  ),
});

export type FormInput = z.input<typeof formSchema>;

export type FormValues = z.output<typeof formSchema>;
