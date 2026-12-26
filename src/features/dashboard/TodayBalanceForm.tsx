import { useState } from 'react';
import { recordId, type RecordWrite } from '../../data/repository';
import { bankBalances } from '../../domain/analytics/netWorth';
import { openingFromToday } from '../../domain/setup';
import { useTracker } from '../../store/tracker';
import { Field } from '../../ui/Field';
import { formatMoney, formatMonth, localDate } from '../../ui/format';
import { MoneyInput } from '../../ui/MoneyInput';
import ui from '../../ui/ui.module.css';

/** Asks what the bank holds now, which people know, and saves the month's opening balance. */
export function TodayBalanceForm({ onDone }: { onDone: () => void }) {
  const commit = useTracker((state) => state.commit);
  const data = useTracker((state) => state.data);
  const today = localDate();
  const month = today.slice(0, 7);
  // A statement import may have set it already: shows what that comes to.
  const [amount, setAmount] = useState(() => {
    const known = bankBalances(data)(month);
    return known === null ? '' : String(known);
  });
  const value = Number(amount);
  const valid = amount !== '' && Number.isFinite(value) && value >= 0;
  const { opening, spent } = valid
    ? openingFromToday(data, month, value)
    : { opening: 0, spent: 0 };

  return (
    <form
      className={ui.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        const balance = { month, startBalance: opening };
        const writes: RecordWrite[] = [
          {
            type: 'set',
            collection: 'monthlyBalances',
            id: recordId.monthlyBalance(balance),
            value: balance,
          },
        ];
        if (spent > 0) {
          const id = crypto.randomUUID();
          writes.push({
            type: 'set',
            collection: 'expenses',
            id,
            value: {
              id,
              date: today,
              category: 'Other',
              subcategory: '',
              amount: spent,
              isAnnual: false,
              notes: 'Spent before tracking started, from the bank balance',
            },
          });
        }
        commit(writes);
        onDone();
      }}
    >
      <Field
        error={amount !== '' && !valid ? 'Enter a bank balance of zero or more.' : undefined}
        label="In the bank today (₹)"
      >
        <MoneyInput data-autofocus onValue={setAmount} placeholder="50,000" value={amount} />
      </Field>
      {spent > 0 ? (
        <p className={ui.notice}>
          More came in this month than you have now, so at least {formatMoney(spent)} was spent
          without being recorded. It's added as one expense, to keep your balance right.
        </p>
      ) : valid ? (
        <p className={ui.caption}>
          {formatMonth(month)} started with {formatMoney(opening)}, going by what you've recorded.
        </p>
      ) : (
        <p className={ui.caption}>
          All your accounts together. What you've recorded this month is already part of it.
        </p>
      )}
      <div className={ui.formActions}>
        <button className={ui.button} disabled={!valid} type="submit">
          {spent > 0 ? 'Save and add the expense' : 'Save bank balance'}
        </button>
      </div>
    </form>
  );
}
