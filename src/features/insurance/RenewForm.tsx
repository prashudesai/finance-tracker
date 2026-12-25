import { useState } from 'react';
import { isValidDate } from '../../domain/calendar';
import { nextRenewal, premiumExpense, premiumRecorded } from '../../domain/insurance';
import type { RecordWrite } from '../../data/repository';
import type { Policy } from '../../schema/records';
import { useTracker } from '../../store/tracker';
import { Field } from '../../ui/Field';
import { localDate } from '../../ui/format';
import { MoneyInput } from '../../ui/MoneyInput';
import ui from '../../ui/ui.module.css';
import { dayAndYear } from './policyText';

/**
 * Marks a premium as paid: the next date moves on, and the premium is added to expenses unless
 * it's already there, as after importing a statement.
 */
export function RenewForm({ policy, onDone }: { policy: Policy; onDone: () => void }) {
  // The household's records, as a premium may be under anyone's name.
  const data = useTracker((state) => state.data);
  const commit = useTracker((state) => state.commit);
  const today = localDate();
  const [premium, setPremium] = useState(String(policy.premium));
  const [paidOn, setPaidOn] = useState(today);
  const [next, setNext] = useState(nextRenewal(policy, today) ?? '');
  const [choice, setChoice] = useState<boolean | null>(null);

  const amount = Number(premium);
  const premiumError = amount > 0 ? null : 'Enter the premium you paid.';
  const paidError = !isValidDate(paidOn)
    ? 'Pick the date you paid.'
    : paidOn > today
      ? 'Pick today or an earlier date.'
      : null;
  const nextError = !isValidDate(next)
    ? 'Pick the next renewal date.'
    : next <= (policy.renewsOn ?? '')
      ? `Pick a date after ${dayAndYear(policy.renewsOn ?? '')}.`
      : null;
  const recorded =
    premiumError || paidError ? null : premiumRecorded(data, policy, { date: paidOn, amount });
  // Already in expenses starts unticked; either way the last word is theirs.
  const addExpense = choice ?? recorded === null;

  return (
    <form
      className={ui.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (premiumError || paidError || nextError) return;
        const writes: RecordWrite[] = [
          {
            type: 'set',
            collection: 'policies',
            id: policy.id,
            value: { ...policy, premium: amount, renewsOn: next },
          },
        ];
        if (addExpense) {
          const id = crypto.randomUUID();
          writes.push({
            type: 'set',
            collection: 'expenses',
            id,
            value: premiumExpense(policy, { id, date: paidOn, amount }),
          });
        }
        commit(writes);
        onDone();
      }}
    >
      <Field error={premiumError ?? undefined} label="Premium paid (₹)">
        <MoneyInput onValue={setPremium} value={premium} />
      </Field>
      <Field error={paidError ?? undefined} label="Paid on">
        <input
          max={today}
          onChange={(event) => setPaidOn(event.target.value)}
          type="date"
          value={paidOn}
        />
      </Field>
      <Field error={nextError ?? undefined} label="Next renewal">
        <input onChange={(event) => setNext(event.target.value)} type="date" value={next} />
      </Field>
      <div className={ui.formWide}>
        <label className={ui.check}>
          <input
            checked={addExpense}
            onChange={(event) => setChoice(event.target.checked)}
            type="checkbox"
          />
          Add to expenses as Insurance
        </label>
        {recorded ? (
          <p className={ui.notice} role="status">
            {recorded.by === 'expense'
              ? `An Insurance expense of this amount is already recorded on ${dayAndYear(recorded.date)}.`
              : `Your recurring item ${recorded.name} already adds this amount to expenses.`}{' '}
            {addExpense ? 'Adding it again would count it twice.' : 'It won’t be added again.'}
          </p>
        ) : null}
      </div>
      <div className={`${ui.actions} ${ui.formWide}`}>
        <button
          className={ui.button}
          disabled={Boolean(premiumError ?? paidError ?? nextError)}
          type="submit"
        >
          Mark as renewed
        </button>
        <button className={ui.quiet} onClick={onDone} type="button">
          Cancel
        </button>
      </div>
    </form>
  );
}
