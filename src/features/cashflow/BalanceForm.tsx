import { useState } from 'react';
import { borrowedToBank, withdrawnToBank } from '../../domain/analytics/flows';
import { checkClosing } from '../../domain/analytics/houseExpense';
import { canCloseMonth } from '../../domain/analytics/reviews';
import { lastDayOfMonth, nextMonth } from '../../domain/calendar';
import { recordId } from '../../data/repository';
import { useTracker } from '../../store/tracker';
import { Choices } from '../../ui/Choices';
import { Field } from '../../ui/Field';
import { formatDay, formatMoney, formatMonth, localDate } from '../../ui/format';
import { MoneyInput } from '../../ui/MoneyInput';
import ui from '../../ui/ui.module.css';
import styles from './BalanceForm.module.css';

/** How the closing balance compares with the month's records, the opening balance included. */
function ClosingCheck({ month, closing }: { month: string; closing: number | null }) {
  const data = useTracker((state) => state.data);
  const check = checkClosing(data, month, closing);
  if (!check) {
    return (
      <p className={`${ui.caption} ${styles.wide}`}>
        Add {formatMonth(month)}'s opening balance too, to see what wasn't recorded.
      </p>
    );
  }
  const { opening, moved, expected, unrecorded } = check;
  const over = unrecorded !== null && unrecorded < 0;
  const returned = withdrawnToBank(data).get(month) ?? 0;
  const borrowed = borrowedToBank(data).get(month) ?? 0;
  return (
    <>
      <dl aria-label="How it adds up" className={styles.working}>
        <div>
          <dt>Opening balance</dt>
          <dd>{formatMoney(opening)}</dd>
        </div>
        <div>
          <dt>Money in, less money out</dt>
          <dd>{formatMoney(moved)}</dd>
        </div>
        <div>
          <dt>Should be left</dt>
          <dd>{formatMoney(expected)}</dd>
        </div>
        {unrecorded === null ? null : (
          <div className={styles.result}>
            <dt>{over ? 'More than expected' : 'Unrecorded spending'}</dt>
            <dd>{formatMoney(Math.abs(unrecorded))}</dd>
          </div>
        )}
      </dl>
      {returned > 0 || borrowed > 0 ? (
        <p className={`${ui.caption} ${styles.wide}`}>
          This counts{' '}
          {[
            ...(returned > 0 ? [`${formatMoney(returned)} you took out of investments`] : []),
            ...(borrowed > 0 ? [`${formatMoney(borrowed)} you borrowed`] : []),
          ].join(' and ')}
          , so your bank balance should have it too.
        </p>
      ) : null}
      {over ? (
        <p className={`${ui.caption} ${styles.wide}`}>
          Check the balances, and for income that isn't recorded.
        </p>
      ) : null}
    </>
  );
}

/**
 * Sets the bank balance at the start or the end of a month. A month's closing balance is saved
 * as the next month's opening one. With `closing`, only that month's end can be entered.
 */
export function BalanceForm({
  month,
  closing = false,
  today = localDate(),
  onDone,
}: {
  month: string;
  closing?: boolean;
  today?: string;
  onDone: () => void;
}) {
  const commit = useTracker((state) => state.commit);
  const balances = useTracker((state) => state.data.monthlyBalances);
  const balanceAt = (key: string) => balances.find((row) => row.month === key)?.startBalance;
  const [selected, setSelected] = useState(month);
  const [picked, setPicked] = useState<'end' | 'start' | null>(null);
  // Null until something is typed, so the amount already saved shows.
  const [typed, setTyped] = useState<string | null>(null);

  // A month that's over, with its opening balance in, is most likely being closed.
  const closable = closing || canCloseMonth(selected, today);
  const suggested = closing || balanceAt(selected) !== undefined ? 'end' : 'start';
  const atEnd = closable && (picked ?? suggested) === 'end';
  const target = atEnd ? nextMonth(selected) : selected;
  const existing = balanceAt(target);
  const amount = typed ?? (existing === undefined ? '' : String(existing));
  const value = Number(amount);
  const valid = amount !== '' && Number.isFinite(value) && value >= 0;
  const kind = atEnd ? 'closing' : 'opening';

  return (
    <form
      className={ui.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        if (
          existing !== undefined &&
          existing !== value &&
          !window.confirm(
            `${formatMonth(selected)}'s ${kind} balance is ${formatMoney(existing)}. Change it to ${formatMoney(value)}?`,
          )
        ) {
          return;
        }
        if (existing !== value) {
          const row = { month: target, startBalance: value };
          commit([
            {
              type: 'set',
              collection: 'monthlyBalances',
              id: recordId.monthlyBalance(row),
              value: row,
            },
          ]);
        }
        onDone();
      }}
    >
      {closing ? null : (
        <Field label="Month">
          <input
            onChange={(event) => {
              if (!event.target.value) return;
              setSelected(event.target.value);
              setPicked(null);
              setTyped(null);
            }}
            type="month"
            value={selected}
          />
        </Field>
      )}
      {closable && !closing ? (
        <Choices
          label="Balance on which day?"
          onChange={setPicked}
          options={[
            { value: 'end', label: 'Month end', hint: formatDay(lastDayOfMonth(selected)) },
            { value: 'start', label: 'Month start', hint: formatDay(`${selected}-01`) },
          ]}
          value={atEnd ? 'end' : 'start'}
        />
      ) : null}
      <Field
        error={amount !== '' && !valid ? 'Enter a bank balance of zero or more.' : undefined}
        label={`Bank balance at the ${atEnd ? 'end' : 'start'} of ${formatMonth(selected)} (₹)`}
      >
        <MoneyInput onValue={setTyped} placeholder="50,000" value={amount} />
      </Field>
      {atEnd ? <ClosingCheck closing={valid ? value : null} month={selected} /> : null}
      <div className={ui.formActions}>
        <button className={ui.button} disabled={!valid} type="submit">
          Save {kind} balance
        </button>
      </div>
      {atEnd ? (
        <p className={`${ui.caption} ${styles.wide}`}>
          This also becomes {formatMonth(target)}'s opening balance.
        </p>
      ) : selected === today.slice(0, 7) && !closable ? (
        <p className={`${ui.caption} ${styles.wide}`}>
          You can enter what's left at month end from {formatDay(lastDayOfMonth(selected))}.
        </p>
      ) : null}
      <details className={`${ui.fold} ${styles.wide}`}>
        <summary>How is the monthly balance calculated?</summary>
        <div className={ui.caption}>
          <p>
            Calculated balance = opening balance + recorded income − recorded expenses − invested
            from the bank + money back from investments + loans paid into the bank.
          </p>
          <p>
            Invested from the bank is every savings contribution paid from the bank, PMS and PPF
            included, and any new investment marked as paid from the bank. PF and NPS come out of
            salary before it's paid, so they aren't deducted.
          </p>
          <p>
            Money back from investments, such as a withdrawal or a matured FD, and a loan marked as
            paid into the bank add to the balance without counting as income.
          </p>
          <p>
            If the closing balance is lower than the calculated balance, the difference is house
            expense: spending that wasn't recorded. It counts as an expense on the dashboard, in
            Analytics and in your goals, and shrinks if you add a forgotten expense later.
          </p>
          <p>
            Enter a bank balance once: what's left at the end of a month is also the next month's
            opening balance. When you first start, older months don't need an opening balance. Don't
            enter the same expenses twice.
          </p>
        </div>
      </details>
    </form>
  );
}
