import type { FieldErrors, UseFormReturn } from 'react-hook-form';
import ui from '../../ui/ui.module.css';
import styles from './HoldingForm.module.css';
import type { FormInput, FormValues } from './holdingFormSchema';
import { averageMonthlyPayout } from '../../domain/holdings';
import { IRREGULAR, PAYOUT_EVERY } from '../../schema/holdings';
import { groupAmount } from '../../ui/amountText';
import { Choices } from '../../ui/Choices';
import { Field } from '../../ui/Field';
import { localDate } from '../../ui/format';
import { MoneyFormInput } from '../../ui/MoneyFormInput';
import { singular } from './payouts';

const PAYOUT_LABELS = {
  none: 'No, it stays invested',
  irregular: 'As they come',
  month: 'Monthly',
  quarter: 'Quarterly',
  'half-year': 'Half-yearly',
  year: 'Yearly',
} as const;

/** What an investment pays into the bank: on a schedule, or as it comes. */
export function PayoutFields({
  form: { control, register, setValue, watch },
  errors,
  suggestion,
  onEvery,
}: {
  form: UseFormReturn<FormInput, unknown, FormValues>;
  errors: FieldErrors<FormInput>;
  /** The interest each time, from the rate and the amount invested. */
  suggestion: number | null;
  onEvery: (value: string) => void;
}) {
  const today = localDate();
  const payoutEvery = watch('payoutEvery');
  const varies = watch('payoutVaries');
  // As they come: what the units are called, and what they pay a month on average.
  const unitLabel = watch('payoutEvery') === IRREGULAR ? singular(watch('unitName') ?? '') : '';
  const expectedMonthly =
    payoutEvery === IRREGULAR
      ? averageMonthlyPayout({
          payout: {
            every: IRREGULAR,
            start: today,
            ...(Number(watch('payoutAmount')) > 0 ? { amount: Number(watch('payoutAmount')) } : {}),
            ...(Number(watch('payoutCycle')) > 0 ? { cycle: Number(watch('payoutCycle')) } : {}),
          },
          ...(Number(watch('unitCount')) > 0
            ? { units: { count: Number(watch('unitCount')), name: 'units' } }
            : {}),
        })
      : 0;
  return (
    <>
      <Choices
        label="Pays out to your bank? Interest, dividends or a profit share"
        onChange={onEvery}
        options={(['none', ...PAYOUT_EVERY, IRREGULAR] as const).map((key) => ({
          value: key,
          label: PAYOUT_LABELS[key],
        }))}
        value={payoutEvery}
      />
      {payoutEvery === IRREGULAR ? (
        <>
          <div className={styles.pair}>
            <Field error={errors.unitCount?.message} label="How many pay out? (optional)">
              <input
                inputMode="numeric"
                placeholder="Such as 28"
                step="1"
                type="number"
                {...register('unitCount', { valueAsNumber: true })}
              />
            </Field>
            <Field error={errors.unitName?.message} label="Called">
              <input placeholder="Such as cows" {...register('unitName')} />
            </Field>
            <Field
              error={errors.payoutAmount?.message}
              label={`Expected each time${unitLabel ? ` per ${unitLabel}` : ''} (₹)`}
            >
              <MoneyFormInput control={control} name="payoutAmount" placeholder="Optional" />
            </Field>
            <Field error={errors.payoutCycle?.message} label="Each pays every (months)">
              <input
                inputMode="numeric"
                placeholder="Optional, such as 20"
                step="1"
                type="number"
                {...register('payoutCycle', { valueAsNumber: true })}
              />
            </Field>
          </div>
          <p className={ui.caption}>
            No schedule: record each payout from the holding's card when it arrives, saying how many
            paid. It's added to your income and counted in returns.
            {expectedMonthly > 0
              ? ` That's about ₹${Math.round(expectedMonthly).toLocaleString('en-IN')} a month on average.`
              : ''}
          </p>
        </>
      ) : payoutEvery !== 'none' ? (
        <>
          <Choices
            label="How much each time?"
            onChange={(value) =>
              setValue('payoutVaries', value === 'varies', { shouldDirty: true })
            }
            options={[
              { value: 'fixed', label: 'Same amount', hint: 'Interest, coupons' },
              { value: 'varies', label: 'Varies', hint: 'Profit share, dividends' },
            ]}
            value={varies ? 'varies' : 'fixed'}
          />
          <div className={styles.pair}>
            {varies ? null : (
              <Field error={errors.payoutAmount?.message} label="Amount each time (₹)">
                <MoneyFormInput
                  control={control}
                  name="payoutAmount"
                  placeholder={suggestion ? groupAmount(String(suggestion)) : ''}
                />
              </Field>
            )}
            <Field error={errors.payoutStart?.message} label="First payout on">
              <input type="date" {...register('payoutStart')} />
            </Field>
            {varies ? null : (
              <Field error={errors.payoutRise?.message} label="Rises each year (%)">
                <input
                  inputMode="decimal"
                  placeholder="Optional, such as 5"
                  step="0.1"
                  type="number"
                  {...register('payoutRise', { valueAsNumber: true })}
                />
              </Field>
            )}
          </div>
          <p className={ui.caption}>
            {!varies && suggestion
              ? `Left blank, it's ₹${suggestion.toLocaleString('en-IN')} from the rate and amount invested. `
              : ''}
            {varies
              ? 'Each payout shows on Home to enter what you got, and is added to your income.'
              : 'Each payout shows on Home to confirm, and is added to your income.'}
          </p>
        </>
      ) : null}
    </>
  );
}
