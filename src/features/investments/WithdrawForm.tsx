import { useState } from 'react';
import { addDays } from '../../domain/calendar';
import { bankBalances } from '../../domain/analytics/netWorth';
import { balancesAfter, shiftBalances } from '../../domain/cashflow';
import { checksFrom, holdingValue, shiftChecks, withdrawalLedger } from '../../domain/holdings';
import { monthsToRaise, raisedBalances } from '../../domain/withdrawnMoney';
import type { Holding, Valuation, Withdrawal } from '../../schema/holdings';
import { useTracker } from '../../store/tracker';
import { Field } from '../../ui/Field';
import { formatMoney, formatPercent, localDate } from '../../ui/format';
import { MoneyInput } from '../../ui/MoneyInput';
import ui from '../../ui/ui.module.css';
import { balanceWrites, checkWrites, InBankChoice, InValueChoice } from './InValue';

const DRAFT = 'draft';

/** Money taken out, with the value left after it, read off the statement. */
export function WithdrawForm({ holding, onDone }: { holding: Holding; onDone: () => void }) {
  const data = useTracker((state) => state.data);
  const commit = useTracker((state) => state.commit);
  const today = localDate();
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState('');
  const [after, setAfter] = useState('');
  const [afterEdited, setAfterEdited] = useState(false);
  const [included, setIncluded] = useState(false);
  // Null until it's changed by hand, so the answer worked out from the records shows.
  const [picked, setPicked] = useState<'yes' | 'no' | null>(null);

  const taken = Number(amount);
  const before = date >= holding.date ? holdingValue(holding, data, date) : 0;
  const left = afterEdited ? after : amount === '' ? '' : String(Math.max(0, before - taken));
  const remaining = Number(left);
  const error =
    date === '' || date > today
      ? 'Enter a date up to today.'
      : date < holding.date
        ? 'Enter a date on or after this investment started.'
        : amount !== '' && !(taken > 0)
          ? 'Enter an amount above zero.'
          : left !== '' && !(remaining >= 0)
            ? 'Enter the value left, zero or more.'
            : null;
  const ready = !error && amount !== '' && left !== '';
  // It goes to the bank. A balance typed in for later is raised, unless it has it already.
  const typedAfter = ready ? balancesAfter(data.monthlyBalances, date) : [];
  const missing = ready ? monthsToRaise(data, { date, amount: taken }) : [];
  const inBank = picked ?? (missing.length > 0 ? 'no' : 'yes');
  const raised = inBank === 'no' ? typedAfter.map((row) => row.month) : [];

  const withdrawal: Withdrawal = {
    id: DRAFT,
    holdingId: holding.id,
    date,
    amount: taken,
    valuationId: DRAFT,
  };
  const valuation: Valuation = { id: DRAFT, holdingId: holding.id, date, value: remaining };
  const entry = ready
    ? withdrawalLedger(
        holding,
        {
          ...data,
          valuations: [...data.valuations, valuation],
          withdrawals: [...data.withdrawals, withdrawal],
        },
        date,
      ).entries.find((row) => row.id === DRAFT)
    : undefined;
  const month = today.slice(0, 7);
  const bank = bankBalances(data)(month);
  const bankAfter = ready
    ? bankBalances({
        ...data,
        withdrawals: [...data.withdrawals, withdrawal],
        monthlyBalances: raisedBalances(data.monthlyBalances, raised, taken),
      })(month)
    : bank;
  const invested = entry ? withdrawalLedger(holding, data, date).invested : 0;
  // The value left after covers its own day; checks after it may not have taken it out.
  const later = date === '' ? [] : checksFrom(holding.id, data.valuations, addDays(date, 1));

  return (
    <form
      className={ui.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        const id = crypto.randomUUID();
        const valuationId = crypto.randomUUID();
        const lowered = included
          ? []
          : shiftChecks(
              data.valuations,
              later.map((row) => row.id),
              -taken,
            );
        commit([
          {
            type: 'set',
            collection: 'valuations',
            id: valuationId,
            value: { ...valuation, id: valuationId },
          },
          {
            type: 'set',
            collection: 'withdrawals',
            id,
            value: {
              ...withdrawal,
              id,
              valuationId,
              ...(lowered.length > 0 ? { shifted: lowered.map((row) => row.id) } : {}),
              ...(typedAfter.length > 0 ? { raised } : {}),
            },
          },
          ...checkWrites(lowered),
          ...balanceWrites(shiftBalances(data.monthlyBalances, [{ months: raised, by: taken }])),
        ]);
        onDone();
      }}
    >
      <Field label="Date">
        <input
          max={today}
          onChange={(event) => {
            setDate(event.target.value);
            // The answer was about the balances after the other date.
            setPicked(null);
          }}
          type="date"
          value={date}
        />
      </Field>
      <Field label="Amount withdrawn (₹)">
        <MoneyInput onValue={setAmount} value={amount} />
      </Field>
      <Field label="Value left after (₹, from your statement)">
        <MoneyInput
          onValue={(typed) => {
            setAfterEdited(true);
            setAfter(typed);
          }}
          value={left}
        />
      </Field>
      {later.length > 0 ? (
        <div className={ui.formWide}>
          <InValueChoice
            checks={later}
            included={included}
            no="No, take it out of the value"
            onChange={setIncluded}
          />
        </div>
      ) : null}
      {typedAfter.length > 0 ? (
        <div className={ui.formWide}>
          <InBankChoice balances={typedAfter} onChange={setPicked} value={inBank} />
        </div>
      ) : null}
      {ready ? (
        <p className={`${ui.caption} ${ui.formWide}`} role="status">
          {bank === null || bankAfter === null ? (
            'Enter your bank balance on Money, and this is added to it.'
          ) : bankAfter > bank ? (
            <span>
              In the bank: {formatMoney(bank)} → <strong>{formatMoney(bankAfter)}</strong>, ready to
              spend or invest.
            </span>
          ) : (
            `Your bank balance stays at ${formatMoney(bank)}.`
          )}
        </p>
      ) : null}
      {error && (amount !== '' || date !== today) ? (
        <p className={`${ui.fieldError} ${ui.formWide}`} role="alert">
          {error}
        </p>
      ) : null}
      {entry ? (
        <div className={ui.formWide}>
          <dl className={ui.detailList}>
            <div>
              <dt>Value before</dt>
              <dd>
                {formatMoney(entry.amount)} + {formatMoney(remaining)} ={' '}
                {formatMoney(entry.amount + remaining)}
              </dd>
            </div>
            <div>
              <dt>Share sold</dt>
              <dd>{formatPercent(entry.amount / (entry.amount + remaining || 1))}</dd>
            </div>
            <div>
              <dt>Cost of what was sold</dt>
              <dd>{formatMoney(entry.cost)}</dd>
            </div>
            <div>
              <dt>Booked profit</dt>
              <dd className={entry.profit < 0 ? ui.loss : ui.gain}>{formatMoney(entry.profit)}</dd>
            </div>
            <div>
              <dt>Still invested</dt>
              <dd>
                {formatMoney(invested)} − {formatMoney(entry.cost)} ={' '}
                {formatMoney(invested - entry.cost)}
              </dd>
            </div>
          </dl>
          <p className={ui.caption}>
            The amount invested goes down by the same share as the value, and the rest of what you
            received is booked profit.
          </p>
        </div>
      ) : null}
      <div className={ui.formActions}>
        <button className={ui.button} disabled={!ready} type="submit">
          Save withdrawal
        </button>
      </div>
    </form>
  );
}
