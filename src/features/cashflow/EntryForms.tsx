import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { useForm, type Control, type FieldPath } from 'react-hook-form';
import { z } from 'zod';
import { isValidDate } from '../../domain/calendar';
import { isLoanFailure } from '../../domain/loan/types';
import { quotePayment, rebuildLoan } from '../../domain/loan';
import {
  ANNUAL_BY_DEFAULT,
  EXPENSE_SUBCATEGORIES,
  frequentCategories,
  optionLists,
} from '../../domain/options';
import { loanPayments } from '../../domain/recurring';
import {
  EMI_CATEGORY,
  expenseSchema,
  incomeSchema,
  type Expense,
  type Income,
} from '../../schema/records';
import { useSettings, useTracker } from '../../store/tracker';
import { Choices } from '../../ui/Choices';
import { Field } from '../../ui/Field';
import { formatDay, formatMoney, formatMonth, localDate } from '../../ui/format';
import { useDateMovesOn } from '../../ui/today';
import { MemberField, useDefaultMember } from '../../ui/MemberField';
import { MoneyFormInput } from '../../ui/MoneyFormInput';
import { MoreOptions } from '../../ui/MoreOptions';
import { Select } from '../../ui/Select';
import ui from '../../ui/ui.module.css';
import { useIsPhone } from '../../ui/useIsPhone';

/** A schedule accounts for its records by month, so one can't be moved out of it. */
function leavesSchedule(row: { recurringMonth?: string | undefined } | undefined, date: string) {
  const month = row?.recurringMonth;
  return month && !date.startsWith(month)
    ? `This came from a recurring schedule, so it stays in ${formatMonth(month)}.`
    : null;
}

const dateSummary = (date: string, today: string) =>
  date === today ? 'Today' : isValidDate(date) ? `${formatDay(date)} ${date.slice(0, 4)}` : '';

/** First and largest in the form, and where a dialog puts the cursor, so typing starts at once. */
function AmountField<Values extends { amount: number }>({
  control,
  error,
  onEdit,
}: {
  control: Control<Values>;
  error: string | undefined;
  onEdit?: () => void;
}) {
  return (
    <div className={ui.formWide}>
      <Field error={error} label="Amount (₹)">
        <MoneyFormInput
          className={ui.bigAmount}
          control={control}
          data-autofocus
          name={'amount' as FieldPath<Values>}
          placeholder="0"
          {...(onEdit ? { onEdit } : {})}
        />
      </Field>
    </div>
  );
}

const incomeForm = incomeSchema.pick({
  date: true,
  member: true,
  source: true,
  amount: true,
  notes: true,
});
type IncomeValues = z.infer<typeof incomeForm>;

const DEFAULT_SOURCE = 'Salary';
const SOURCES_SHOWN = 5;
/** Who income belongs to until someone is picked. */
const HOUSEHOLD = 'Household';

/** The sources entered most, always with the one the form starts on. */
function frequentSources(income: Income[], choices: string[], today: string) {
  const used = frequentCategories(
    income.map((row) => ({ ...row, category: row.source })),
    choices,
    today,
    SOURCES_SHOWN,
  );
  return used.includes(DEFAULT_SOURCE) || !choices.includes(DEFAULT_SOURCE)
    ? used
    : [DEFAULT_SOURCE, ...used].slice(0, SOURCES_SHOWN);
}

export function IncomeForm({ initial, onDone }: { initial?: Income; onDone?: () => void }) {
  const commit = useTracker((state) => state.commit);
  const income = useTracker((state) => state.data.income);
  const settings = useSettings();
  const options = optionLists(settings);
  const defaultMember = useDefaultMember();
  const phone = useIsPhone();
  const today = localDate();
  const form = useForm<IncomeValues>({
    resolver: zodResolver(incomeForm),
    defaultValues: initial ?? {
      date: today,
      member: defaultMember || HOUSEHOLD,
      source: DEFAULT_SOURCE,
      notes: '',
    },
  });
  const { control, register, handleSubmit, reset, setError, setValue, watch, formState } = form;
  const { errors } = formState;
  const source = watch('source');
  const date = watch('date');
  useDateMovesOn(today, date, initial ? null : () => setValue('date', today));
  const frequent = initial ? [] : frequentSources(income, options.incomeSources, today);
  const [allSources, setAllSources] = useState(false);
  // Income for someone since removed from the family keeps their name.
  const members = [
    ...new Set([HOUSEHOLD, ...settings.familyMembers, ...(initial ? [initial.member] : [])]),
  ];
  const pickFromFew = frequent.length > 1 && !allSources && frequent.includes(source);

  const save = (values: IncomeValues) => {
    const moved = leavesSchedule(initial, values.date);
    if (moved) {
      setError('date', { message: moved });
      return;
    }
    const id = initial?.id ?? crypto.randomUUID();
    commit([{ type: 'set', collection: 'income', id, value: { ...initial, ...values, id } }]);
    reset({ date: values.date, member: values.member, source: values.source, notes: '' });
    setAllSources(false);
    onDone?.();
  };

  // What the folded fields are set to, so an old date is never a surprise.
  const more = [dateSummary(date, today), watch('notes') ? 'Note added' : '']
    .filter(Boolean)
    .join(' · ');

  return (
    <form className={ui.form} onSubmit={(event) => void handleSubmit(save)(event)}>
      <AmountField control={control} error={errors.amount?.message} />
      {pickFromFew ? (
        <div className={ui.formWide}>
          <Choices
            error={errors.source?.message}
            extra={{ label: 'All sources', onClick: () => setAllSources(true) }}
            label="Source"
            onChange={(value) => setValue('source', value, { shouldDirty: true })}
            options={frequent.map((name) => ({ value: name, label: name }))}
            value={source}
          />
        </div>
      ) : (
        <Field label="Source" error={errors.source?.message}>
          <Select addTo="incomeSources" options={options.incomeSources} {...register('source')} />
        </Field>
      )}
      {settings.familyMembers.length > 1 ? (
        <Field error={errors.member?.message} label="Family Member">
          <Select options={members} {...register('member')} />
        </Field>
      ) : null}
      <MoreOptions
        hasError={Boolean(errors.date ?? errors.notes)}
        label="Date and details"
        startOpen={initial !== undefined || !phone}
        summary={more}
      >
        <Field label="Date" error={errors.date?.message}>
          <input type="date" {...register('date')} />
        </Field>
        <Field label="Notes (Optional)" error={errors.notes?.message}>
          <input placeholder="e.g., performance bonus" {...register('notes')} />
        </Field>
      </MoreOptions>
      <div className={ui.formActions}>
        <button className={ui.button} type="submit">
          {initial ? 'Save income' : 'Add income'}
        </button>
      </div>
    </form>
  );
}

const expenseForm = expenseSchema
  .pick({ date: true, category: true, amount: true, notes: true })
  .extend({
    category: z.string().min(1, 'Choose a category.').max(100),
    subcategory: z.string().max(100),
    annual: z.boolean(),
    member: z.string().max(100),
    loanId: z.string(),
    repaymentType: z.enum(['emi', 'part-payment']),
    partPaymentAction: z.enum(['keep', 'reduce']),
  });
type ExpenseValues = z.infer<typeof expenseForm>;

export function ExpenseForm({ initial, onDone }: { initial?: Expense; onDone?: () => void }) {
  const commit = useTracker((state) => state.commit);
  const expenses = useTracker((state) => state.data.expenses);
  const loans = useTracker((state) => state.data.loans);
  const settings = useSettings();
  const options = optionLists(settings);
  const [error, setError] = useState('');
  const form = useForm<ExpenseValues>({
    resolver: zodResolver(expenseForm),
    defaultValues: {
      date: initial?.date ?? localDate(),
      category: initial?.category ?? '',
      subcategory: initial?.subcategory ?? '',
      member: initial?.member ?? '',
      annual: initial?.isAnnual ?? false,
      loanId: initial?.loanId ?? '',
      repaymentType: initial?.repaymentType ?? 'emi',
      partPaymentAction: initial?.partPaymentAction ?? 'keep',
      notes: initial?.notes ?? '',
      ...(initial ? { amount: initial.amount } : {}),
    },
  });
  const { control, register, handleSubmit, reset, watch, getValues, setValue, formState } = form;
  const { errors } = formState;
  const category = watch('category');
  const loanId = watch('loanId');
  const date = watch('date');
  const repaymentType = watch('repaymentType');
  const partPaymentAction = watch('partPaymentAction');
  const amount = watch('amount');
  const isEmi = category === EMI_CATEGORY;
  const subcategories = EXPENSE_SUBCATEGORIES[category];
  const shownCategory = useRef(category);
  // An amount someone typed stays; only an empty one fills in from the loan's EMI.
  const amountTyped = useRef(false);
  const phone = useIsPhone();
  const today = localDate();
  useDateMovesOn(today, date, initial ? null : () => setValue('date', today));
  const frequent = initial ? [] : frequentCategories(expenses, options.expenseCategories, today);
  const [allCategories, setAllCategories] = useState(false);
  const pickFromFew =
    frequent.length > 1 && !allCategories && (category === '' || frequent.includes(category));

  // Follows the older form: these categories default to annual, and an EMI suggests its amount.
  useEffect(() => {
    if (shownCategory.current === category) return;
    shownCategory.current = category;
    setValue('annual', ANNUAL_BY_DEFAULT.includes(category));
    setValue('subcategory', '');
  }, [category, setValue]);

  useEffect(() => {
    const loan = loans.find((row) => row.id === loanId);
    const typed = amountTyped.current && getValues('amount') > 0;
    if (initial || typed || !isEmi || !loan || repaymentType !== 'emi' || !date) return;
    const quote = quotePayment(loan, loanPayments(expenses, loan.id), date);
    if (!isLoanFailure(quote) && !quote.paidOff) setValue('amount', quote.amount);
  }, [date, expenses, getValues, initial, isEmi, loanId, loans, repaymentType, setValue]);

  const partPaymentResult = (() => {
    const loan = loans.find((row) => row.id === loanId);
    if (!isEmi || !loan || repaymentType !== 'part-payment' || !(amount > 0) || !date) return '';
    const id = initial?.id ?? 'preview';
    const preview = {
      id,
      date,
      amount,
      category: EMI_CATEGORY,
      loanId,
      repaymentType,
      partPaymentAction,
    };
    const others = loanPayments(expenses, loan.id).filter((row) => row.id !== id);
    const result = rebuildLoan(loan, [...others, preview], { asOf: date });
    if (isLoanFailure(result)) return result.error;
    return `${partPaymentAction === 'reduce' ? 'New EMI' : 'EMI stays'} ${formatMoney(result.emi)} · Outstanding after this payment ${formatMoney(result.remaining)}`;
  })();

  const save = ({
    annual,
    member,
    loanId: loan,
    repaymentType: kind,
    partPaymentAction: action,
    ...values
  }: ExpenseValues) => {
    setError('');
    const moved = leavesSchedule(initial, values.date);
    if (moved) {
      form.setError('date', { message: moved });
      return;
    }
    const id = initial?.id ?? crypto.randomUUID();
    const value: Expense = {
      ...initial,
      ...values,
      id,
      isAnnual: annual,
      ...(member ? { member } : {}),
      ...(isEmi ? { loanId: loan, repaymentType: kind, isAnnual: false } : {}),
    };
    // `initial` must not bring back what was just cleared.
    if (!member) delete value.member;
    if (isEmi && kind === 'part-payment') value.partPaymentAction = action;
    else delete value.partPaymentAction;
    if (!isEmi) {
      delete value.loanId;
      delete value.repaymentType;
      delete value.interestOverride;
      delete value.interestPaid;
    }
    if (isEmi) {
      const target = loans.find((row) => row.id === loan);
      if (!target) {
        setError('Select the loan this payment is for.');
        return;
      }
      const others = loanPayments(expenses, loan).filter((row) => row.id !== id);
      const check = rebuildLoan(target, [...others, value], { asOf: localDate() });
      if (isLoanFailure(check)) {
        setError(check.error);
        return;
      }
    }
    commit([{ type: 'set', collection: 'expenses', id, value }]);
    reset({
      date: values.date,
      category: values.category,
      subcategory: '',
      member: '',
      annual: ANNUAL_BY_DEFAULT.includes(values.category),
      loanId: '',
      repaymentType: 'emi',
      partPaymentAction: 'keep',
      notes: '',
    });
    amountTyped.current = false;
    setAllCategories(false);
    onDone?.();
  };

  // What the folded fields are set to, so an old date or an annual tick is never a surprise.
  const annual = watch('annual') && !isEmi;
  const more = [
    dateSummary(date, today),
    watch('member') || 'Household',
    annual ? 'Annual' : '',
    watch('notes') ? 'Note added' : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <form className={ui.form} onSubmit={(event) => void handleSubmit(save)(event)}>
      <AmountField
        control={control}
        error={errors.amount?.message}
        onEdit={() => {
          amountTyped.current = true;
        }}
      />
      {pickFromFew ? (
        <div className={ui.formWide}>
          <Choices
            error={errors.category?.message}
            extra={{ label: 'All categories', onClick: () => setAllCategories(true) }}
            label="Category"
            onChange={(value) =>
              setValue('category', value, {
                shouldDirty: true,
                shouldValidate: formState.isSubmitted,
              })
            }
            options={frequent.map((name) => ({ value: name, label: name }))}
            value={category}
          />
        </div>
      ) : (
        <Field label="Category" error={errors.category?.message}>
          <Select
            addTo="expenseCategories"
            options={options.expenseCategories}
            placeholder="-- Select category --"
            {...register('category')}
          />
        </Field>
      )}
      {subcategories ? (
        <Field label="Expense type">
          <Select
            options={subcategories}
            placeholder="-- Select type --"
            {...register('subcategory')}
          />
        </Field>
      ) : null}
      {isEmi ? (
        <>
          <Field label="Select Loan/Debt">
            <select {...register('loanId')}>
              <option value="">-- Select Debt --</option>
              {loans.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.member ? `${row.type} · ${row.member}` : row.type}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Payment type">
            <select {...register('repaymentType')}>
              <option value="emi">Monthly EMI</option>
              <option value="part-payment">Part Payment</option>
            </select>
          </Field>
          {repaymentType === 'part-payment' ? (
            <Field label="After this payment">
              <select {...register('partPaymentAction')}>
                <option value="keep">Keep EMI same, shorten tenure</option>
                <option value="reduce">Reduce EMI, keep tenure</option>
              </select>
            </Field>
          ) : null}
        </>
      ) : null}
      {partPaymentResult ? <p className={ui.caption}>{partPaymentResult}</p> : null}
      <MoreOptions
        hasError={Boolean(errors.date ?? errors.notes)}
        label="Date and details"
        startOpen={initial !== undefined || !phone}
        summary={more}
      >
        <Field label="Date" error={errors.date?.message}>
          <input type="date" {...register('date')} />
        </Field>
        <MemberField
          label="Family Member (Optional)"
          placeholder="-- Household --"
          {...register('member')}
        />
        <Field label="Notes (Optional)" error={errors.notes?.message}>
          <input placeholder="e.g., Medical checkup" {...register('notes')} />
        </Field>
        {isEmi ? null : (
          <label className={ui.check}>
            <input type="checkbox" {...register('annual')} /> Annual expense: paid once a year or
            so, not every month
          </label>
        )}
      </MoreOptions>
      {error ? (
        <p className={ui.fieldError} role="alert" style={{ gridColumn: '1 / -1', margin: 0 }}>
          {error}
        </p>
      ) : null}
      <div className={ui.formActions}>
        <button className={`${ui.button} ${ui.expense}`} type="submit">
          {initial ? 'Save expense' : 'Add expense'}
        </button>
      </div>
    </form>
  );
}
