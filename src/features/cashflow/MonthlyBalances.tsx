import { ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  balanceHistory,
  balanceYears,
  type BalanceHistoryRow,
} from '../../domain/analytics/netWorth';
import { closeMonth } from '../../domain/analytics/houseExpense';
import { bankBalances } from '../../domain/analytics/netWorth';
import { financialYearLabel, financialYearStart, nextMonth } from '../../domain/calendar';
import { recordId } from '../../data/repository';
import { useSaveSettings, useSettings, useTracker } from '../../store/tracker';
import { Field } from '../../ui/Field';
import { formatMoney, formatMonth, localDate } from '../../ui/format';
import { useFollowing } from '../../ui/today';
import { Modal } from '../../ui/Modal';
import { MoneyInput } from '../../ui/MoneyInput';
import ui from '../../ui/ui.module.css';
import { useIsPhone } from '../../ui/useIsPhone';
import { SortHeader, useSort, type SortValue } from '../../ui/useSort';
import styles from './MonthlyBalances.module.css';

/** With `closing`, the amount is that month's closing balance, which opens the next month. */
export function BalanceForm({
  month,
  closing = false,
  onDone,
}: {
  month: string;
  closing?: boolean;
  onDone: () => void;
}) {
  const commit = useTracker((state) => state.commit);
  const balances = useTracker((state) => state.data.monthlyBalances);
  const startingBalance = (key: string) => balances.find((row) => row.month === key)?.startBalance;
  const target = closing ? nextMonth(month) : month;
  const opening = startingBalance(target);
  const [selected, setSelected] = useState(target);
  const [amount, setAmount] = useState(opening === undefined ? '' : String(opening));
  const value = Number(amount);
  const valid = amount !== '' && Number.isFinite(value) && value >= 0;

  return (
    <form
      className={ui.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        if (
          startingBalance(selected) !== undefined &&
          !window.confirm(
            `A bank balance already exists for ${formatMonth(selected)}. Update the same record?`,
          )
        ) {
          return;
        }
        const row = { month: selected, startBalance: value };
        commit([
          {
            type: 'set',
            collection: 'monthlyBalances',
            id: recordId.monthlyBalance(row),
            value: row,
          },
        ]);
        onDone();
      }}
    >
      {closing ? null : (
        <Field label="Month">
          <input
            onChange={(event) => {
              const existing = startingBalance(event.target.value);
              setSelected(event.target.value);
              setAmount(existing === undefined ? '' : String(existing));
            }}
            type="month"
            value={selected}
          />
        </Field>
      )}
      <Field
        error={amount !== '' && !valid ? 'Enter a bank balance of zero or more.' : undefined}
        label={
          closing
            ? `Bank balance at the end of ${formatMonth(month)} (₹)`
            : 'Bank balance at start of selected month (₹)'
        }
      >
        <MoneyInput onValue={setAmount} placeholder="50,000" value={amount} />
      </Field>
      <div className={ui.formActions}>
        <button className={ui.button} disabled={!valid} type="submit">
          {closing ? 'Save closing balance' : 'Save opening balance'}
        </button>
      </div>
      {closing ? (
        <p className={ui.caption}>This also becomes {formatMonth(target)}'s opening balance.</p>
      ) : null}
      <details className={ui.fold}>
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
            Enter a bank balance once, at the start of a month. It's also the previous month's
            closing balance: November 1 opening is October 31 closing. When you first start, older
            months don't need an opening balance. Don't enter the same expenses twice.
          </p>
        </div>
      </details>
    </form>
  );
}

const NEGATIVE_NOTE = 'Negative difference: review balances or missing income.';

type HistoryColumn = keyof BalanceHistoryRow;

const historyValue = (row: BalanceHistoryRow, column: HistoryColumn): SortValue =>
  row[column] ?? Number.NEGATIVE_INFINITY;

const MONEY_COLUMNS: { column: HistoryColumn; label: string }[] = [
  { column: 'opening', label: 'Opening balance' },
  { column: 'income', label: 'Monthly income' },
  { column: 'expenses', label: 'Expenses' },
  { column: 'invested', label: 'Invested from the bank' },
  { column: 'moneyIn', label: 'Other money in' },
  { column: 'surplus', label: 'Surplus balance' },
];

function BalanceHistory() {
  const data = useTracker((state) => state.data);
  const commit = useTracker((state) => state.commit);
  const today = localDate();
  const [year, setYear] = useFollowing(financialYearStart(today));
  const rows = useMemo(() => balanceHistory(data, year, today), [data, year, today]);
  // Money back from investments and loans shows only in a year that had any.
  const columns = MONEY_COLUMNS.filter(
    ({ column }) => column !== 'moneyIn' || rows.some((row) => row.moneyIn > 0),
  );
  const { sorted, sort, toggle } = useSort(rows, historyValue);
  const phone = useIsPhone();
  const deleteButton = (month: string) => (
    <button
      aria-label={`Delete opening balance for ${formatMonth(month)}`}
      className={ui.quiet}
      onClick={() => {
        if (window.confirm(`Delete the balance for ${formatMonth(month)}?`)) {
          commit([{ type: 'delete', collection: 'monthlyBalances', id: month }]);
        }
      }}
      type="button"
    >
      Delete
    </button>
  );
  const houseExpense = (row: BalanceHistoryRow) => (
    <span>
      {row.houseExpense === null
        ? "Awaiting next month's opening balance"
        : formatMoney(row.houseExpense)}
      {row.houseExpense !== null && row.houseExpense < 0 ? (
        <span className={ui.caption} style={{ display: 'block' }}>
          {NEGATIVE_NOTE}
        </span>
      ) : null}
    </span>
  );

  return (
    <div className={ui.page}>
      <Field label="Financial year">
        <select onChange={(event) => setYear(Number(event.target.value))} value={year}>
          {balanceYears(data, today).map((option) => (
            <option key={option} value={option}>
              {financialYearLabel(option)}
            </option>
          ))}
        </select>
      </Field>
      <p className={ui.caption}>Completed months only. Current and future months are hidden.</p>
      {sorted.length === 0 ? (
        <p className={ui.empty}>No completed monthly records for this financial year.</p>
      ) : phone ? (
        // One line a month, opening for its figures.
        <ul className={styles.months}>
          {rows
            .toSorted((a, b) => b.month.localeCompare(a.month))
            .map((row) => (
              <li key={row.month}>
                <details>
                  <summary className={styles.line}>
                    <strong>{formatMonth(row.month)}</strong>
                    <span>
                      {formatMoney(row.surplus)}
                      <small>surplus balance</small>
                    </span>
                    <ChevronDown aria-hidden="true" className={ui.foldArrow} size={18} />
                  </summary>
                  <dl className={ui.detailList}>
                    {columns.map(({ column, label }) => (
                      <div key={column}>
                        <dt>{label}</dt>
                        <dd>{formatMoney(row[column] as number)}</dd>
                      </div>
                    ))}
                    <div>
                      <dt>Unrecorded house expense</dt>
                      <dd>{houseExpense(row)}</dd>
                    </div>
                  </dl>
                  <div className={ui.formActions}>{deleteButton(row.month)}</div>
                </details>
              </li>
            ))}
        </ul>
      ) : (
        <div aria-label="Scrollable table" className={ui.tableWrap} role="group" tabIndex={0}>
          <table className={`${ui.table} ${ui.stackTable}`}>
            <thead>
              <tr>
                <SortHeader column="month" label="Month" onSort={toggle} sort={sort} />
                {columns.map(({ column, label }) => (
                  <SortHeader
                    column={column}
                    key={column}
                    label={label}
                    numeric
                    onSort={toggle}
                    sort={sort}
                  />
                ))}
                <SortHeader
                  column="houseExpense"
                  label="Unrecorded house expense"
                  numeric
                  onSort={toggle}
                  sort={sort}
                />
                <th scope="col">
                  <span className={ui.visuallyHidden}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((row) => (
                <tr key={row.month}>
                  <td>
                    <strong>{formatMonth(row.month)}</strong>
                  </td>
                  {columns.map(({ column, label }) => (
                    <td className={ui.numeric} data-label={label} key={column}>
                      {formatMoney(row[column] as number)}
                    </td>
                  ))}
                  <td className={ui.numeric} data-label="Unrecorded house expense">
                    {houseExpense(row)}
                  </td>
                  <td>{deleteButton(row.month)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export function MonthlyBalances({ month }: { month: string }) {
  const data = useTracker((state) => state.data);
  const [setting, setSetting] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const close = closeMonth(data, month);
  const canEdit = useTracker((state) => state.canEdit);
  const settings = useSettings();
  const save = useSaveSettings();

  // Until the month closes, what the records say is in the bank so far.
  const soFar =
    close.closing === null && close.opening !== null && month === localDate().slice(0, 7)
      ? bankBalances(data)(month)
      : null;

  return (
    <section className={ui.card} id="balances">
      <div className={ui.cardHeader} style={{ flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: '1.3rem' }}>Monthly balances</h2>
        <div className={ui.actions}>
          <button className={ui.quiet} onClick={() => setShowHistory(true)} type="button">
            View balance history
          </button>
          <button className={ui.button} onClick={() => setSetting(true)} type="button">
            + Set bank balance
          </button>
        </div>
      </div>
      <div className={ui.metrics}>
        <div className={ui.metric}>
          <div className={ui.label}>Opening balance</div>
          <div className={ui.metricValue}>
            {close.opening === null ? 'Not set' : formatMoney(close.opening)}
          </div>
        </div>
        <div className={ui.metric}>
          <div className={ui.label}>{soFar === null ? 'Closing balance' : 'In the bank now'}</div>
          <div className={ui.metricValue}>
            {soFar !== null
              ? formatMoney(soFar)
              : close.closing === null
                ? 'At month end'
                : formatMoney(close.closing)}
          </div>
          <div className={ui.caption}>
            {soFar === null
              ? `Also ${formatMonth(nextMonth(month))}'s opening`
              : "Opening balance with this month's entries"}
          </div>
        </div>
      </div>
      <label className={ui.check}>
        <input
          checked={settings.bankInNetWorth}
          disabled={!canEdit}
          onChange={(event) => save({ bankInNetWorth: event.target.checked })}
          type="checkbox"
        />{' '}
        Count the bank balance in net worth. Turn this off if a savings account is already one of
        your investments, so it isn't counted twice.
      </label>
      {setting ? (
        <Modal onClose={() => setSetting(false)} title="Set bank balance">
          <BalanceForm month={month} onDone={() => setSetting(false)} />
        </Modal>
      ) : null}
      {showHistory ? (
        <Modal onClose={() => setShowHistory(false)} title="Balance history" wide>
          <BalanceHistory />
        </Modal>
      ) : null}
    </section>
  );
}
