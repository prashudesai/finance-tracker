import { useState } from 'react';
import { checksFrom, shiftChecks } from '../../domain/holdings';
import type { Holding } from '../../schema/holdings';
import { useTracker } from '../../store/tracker';
import { Field } from '../../ui/Field';
import { formatMoney, localDate } from '../../ui/format';
import { MoneyInput } from '../../ui/MoneyInput';
import ui from '../../ui/ui.module.css';
import { checkWrites, InValueChoice } from './InValue';
import { singular } from './payouts';

/**
 * Records a payout as it arrives. For a holding of units, such as cows, it asks how many paid
 * and suggests the amount from what each is expected to bring, which can be changed.
 */
export function PayoutForm({
  label,
  expected,
  units,
  onSave,
}: {
  label: string;
  /** What one payout brings, or one unit's when there are units. */
  expected?: number | undefined;
  units?: Holding['units'];
  onSave: (date: string, amount: number, units?: number) => void;
}) {
  const [date, setDate] = useState(localDate());
  const [count, setCount] = useState('1');
  const [amount, setAmount] = useState(expected === undefined ? '' : String(expected));
  const [typed, setTyped] = useState(false);
  const how = Number(count);
  const countValid = !units || (Number.isInteger(how) && how >= 1 && how <= units.count);
  const value = Number(amount);
  const valid = amount !== '' && Number.isFinite(value) && value > 0 && date !== '' && countValid;
  return (
    <form
      className={ui.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onSave(date, value, units ? how : undefined);
      }}
    >
      <Field label="Date">
        <input
          max={localDate()}
          onChange={(event) => setDate(event.target.value)}
          type="date"
          value={date}
        />
      </Field>
      {units ? (
        <Field
          error={countValid ? undefined : `Enter 1 to ${units.count}.`}
          label={`How many ${units.name} paid?`}
        >
          <input
            inputMode="numeric"
            max={units.count}
            min={1}
            onChange={(event) => {
              setCount(event.target.value);
              // The amount follows the count until it's typed over.
              const next = Number(event.target.value);
              if (!typed && expected && Number.isInteger(next) && next > 0) {
                setAmount(String(Math.round(next * expected)));
              }
            }}
            step={1}
            type="number"
            value={count}
          />
        </Field>
      ) : null}
      <Field label={label}>
        <MoneyInput
          onValue={(typed) => {
            setAmount(typed);
            setTyped(true);
          }}
          value={amount}
        />
      </Field>
      {units && expected ? (
        <p className={ui.caption}>
          Suggested at {formatMoney(expected)} per {singular(units.name)}; change it to what came.
        </p>
      ) : null}
      <div className={ui.formActions}>
        <button className={ui.button} disabled={!valid} type="submit">
          Save
        </button>
      </div>
    </form>
  );
}

export function AmountForm({
  label,
  button,
  initial,
  onSave,
}: {
  label: string;
  button: string;
  initial?: number;
  onSave: (date: string, amount: number) => void;
}) {
  const [date, setDate] = useState(localDate());
  const [amount, setAmount] = useState(initial === undefined ? '' : String(initial));
  const value = Number(amount);
  const valid = amount !== '' && Number.isFinite(value) && value >= 0 && date !== '';
  return (
    <form
      className={ui.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onSave(date, value);
      }}
    >
      <Field label="Date">
        <input
          max={localDate()}
          onChange={(event) => setDate(event.target.value)}
          type="date"
          value={date}
        />
      </Field>
      <Field label={label}>
        <MoneyInput onValue={setAmount} value={amount} />
      </Field>
      <div className={ui.formActions}>
        <button className={ui.button} disabled={!valid} type="submit">
          {button}
        </button>
      </div>
    </form>
  );
}

/**
 * Adds money to a holding. When a value was checked on or after the date, it asks whether the
 * money is already in that value; if not, those checks are raised with it, and the entry
 * remembers them so deleting it lowers them again.
 */
export function ContributionForm({ holding, onDone }: { holding: Holding; onDone: () => void }) {
  const data = useTracker((state) => state.data);
  const commit = useTracker((state) => state.commit);
  const [date, setDate] = useState(localDate());
  const [amount, setAmount] = useState('');
  const [included, setIncluded] = useState(false);
  const value = Number(amount);
  const valid = amount !== '' && Number.isFinite(value) && value > 0 && date !== '';
  const checks = date === '' ? [] : checksFrom(holding.id, data.valuations, date);

  const save = () => {
    const id = crypto.randomUUID();
    const raised = included
      ? []
      : shiftChecks(
          data.valuations,
          checks.map((row) => row.id),
          value,
        );
    commit([
      {
        type: 'set',
        collection: 'contributions',
        id,
        value: {
          id,
          holdingId: holding.id,
          date,
          amount: value,
          automatic: false,
          ...(raised.length > 0 ? { shifted: raised.map((row) => row.id) } : {}),
        },
      },
      ...checkWrites(raised),
    ]);
    onDone();
  };

  return (
    <form
      className={ui.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) save();
      }}
    >
      <Field label="Date">
        <input
          max={localDate()}
          onChange={(event) => setDate(event.target.value)}
          type="date"
          value={date}
        />
      </Field>
      <Field label="Amount (₹)">
        <MoneyInput data-autofocus onValue={setAmount} value={amount} />
      </Field>
      <InValueChoice
        checks={checks}
        included={included}
        no="No, add it to the value"
        onChange={setIncluded}
      />
      <div className={ui.formActions}>
        <button className={ui.button} disabled={!valid} type="submit">
          Save contribution
        </button>
      </div>
    </form>
  );
}
