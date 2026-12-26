import { ArrowDownToLine, History, Landmark, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { holdingLabel, type CategoryRow, type PositionRow } from '../../domain/analytics/positions';
import type { RecordWrite } from '../../data/repository';
import {
  averageMonthlyPayout,
  checksFrom,
  returnMeasure,
  shiftChecks,
  valueHistory,
} from '../../domain/holdings';
import { useSettings, useTracker } from '../../store/tracker';
import { Field } from '../../ui/Field';
import { formatDay, formatMoney, formatPercent, localDate, signedMoney } from '../../ui/format';
import { Modal } from '../../ui/Modal';
import { MoneyInput } from '../../ui/MoneyInput';
import { TrendLine } from '../../ui/TrendLine';
import ui from '../../ui/ui.module.css';
import { CategoryDetail } from './CategoryDetail';
import styles from './CategoryDetail.module.css';
import { HoldingForm } from './HoldingForm';
import { HoldingHistory } from './HoldingHistory';
import { checkWrites, InValueChoice } from './InValue';
import { counted, receivedWrites, singular } from './payouts';
import { IRREGULAR, type Holding } from '../../schema/records';
import { WithdrawForm } from './WithdrawForm';
import { isAccountNumber } from '../../domain/activity';

type Action = 'value' | 'contribution' | 'withdraw' | 'history' | 'edit' | 'payout';

/**
 * Records a payout as it arrives. For a holding of units, such as cows, it asks how many paid
 * and suggests the amount from what each is expected to bring, which can be changed.
 */
function PayoutForm({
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

function AmountForm({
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
function ContributionForm({ holding, onDone }: { holding: Holding; onDone: () => void }) {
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

/** Money into any investment, picked here: the ones added to last come first. */
export function AddMoneyDialog({
  rows,
  onClose,
  onNew,
}: {
  rows: readonly PositionRow[];
  onClose: () => void;
  onNew: () => void;
}) {
  const data = useTracker((state) => state.data);
  // A holding withdrawn in full is closed.
  const open = rows
    .filter(
      ({ holding, position }) =>
        position.current !== 0 || !data.withdrawals.some((row) => row.holdingId === holding.id),
    )
    .map(({ holding }) => holding);
  const latest = new Map<string, string>();
  for (const { holdingId, date } of data.contributions) {
    if (date > (latest.get(holdingId) ?? '')) latest.set(holdingId, date);
  }
  const holdings = open.sort((a, b) =>
    (latest.get(b.id) ?? '').localeCompare(latest.get(a.id) ?? ''),
  );
  const [id, setId] = useState(holdings.length === 1 ? (holdings[0]?.id ?? '') : '');
  const chosen = holdings.find((holding) => holding.id === id);

  return (
    <Modal onClose={onClose} title="Money into an investment">
      {holdings.length === 0 ? (
        <div className={ui.page}>
          <p className={ui.empty}>You have no investments yet.</p>
          <button className={ui.primaryWide} onClick={onNew} type="button">
            Add an investment
          </button>
        </div>
      ) : (
        <div className={ui.page}>
          <Field label="Which one?">
            <select
              data-autofocus
              onChange={(event) => setId(event.target.value)}
              value={chosen ? id : ''}
            >
              <option value="">-- Select investment --</option>
              {holdings.map((holding) => (
                <option key={holding.id} value={holding.id}>
                  {holdingLabel(holding, open)}
                </option>
              ))}
            </select>
          </Field>
          {chosen?.autoContribute ? (
            <p className={ui.caption}>
              Its monthly contribution is added automatically. Enter only money on top of that.
            </p>
          ) : null}
          {chosen ? <ContributionForm holding={chosen} key={id} onDone={onClose} /> : null}
        </div>
      )}
    </Modal>
  );
}

function HoldingCard({
  row,
  color,
  portfolioShare,
  today,
}: {
  row: PositionRow;
  color: string;
  portfolioShare: number | null;
  today: string;
}) {
  const data = useTracker((state) => state.data);
  const commit = useTracker((state) => state.commit);
  const [action, setAction] = useState<Action | null>(null);
  const { holding, position } = row;
  const settings = useSettings();
  const measure = returnMeasure(holding, settings);
  // Deposits and bonds pay interest; anything else, such as a profit share, a payout.
  const payoutWord =
    measure === 'rate' && holding.payout?.every !== IRREGULAR ? 'Interest' : 'Payout';
  const close = () => setAction(null);
  const hasWithdrawals = data.withdrawals.some((item) => item.holdingId === holding.id);
  const closed = hasWithdrawals && position.current === 0;

  const remove = () => {
    if (!window.confirm(`Delete ${holding.name} and all its history?`)) return;
    const writes: RecordWrite[] = [
      { type: 'delete', collection: 'holdings', id: holding.id },
      ...data.contributions
        .filter((item) => item.holdingId === holding.id)
        .map((item): RecordWrite => ({ type: 'delete', collection: 'contributions', id: item.id })),
      ...data.valuations
        .filter((item) => item.holdingId === holding.id)
        .map((item): RecordWrite => ({ type: 'delete', collection: 'valuations', id: item.id })),
      ...data.withdrawals
        .filter((item) => item.holdingId === holding.id)
        .map((item): RecordWrite => ({ type: 'delete', collection: 'withdrawals', id: item.id })),
      ...data.interestCredits
        .filter((item) => item.holdingId === holding.id)
        .map((item): RecordWrite => ({
          type: 'delete',
          collection: 'interestCredits',
          id: item.id,
        })),
      ...data.epsUpdates
        .filter((item) => item.holdingId === holding.id)
        .map((item): RecordWrite => ({ type: 'delete', collection: 'epsUpdates', id: item.id })),
      // Interest already received stays in income, as the money did arrive.
      ...data.payouts
        .filter((item) => item.holdingId === holding.id)
        .map((item): RecordWrite => ({ type: 'delete', collection: 'payouts', id: item.id })),
    ];
    commit(writes);
  };

  const history = valueHistory([holding], data, today, 13).map((point) => point.value);
  const ret =
    measure === 'rate'
      ? holding.rate === undefined
        ? null
        : `${holding.rate.toFixed(2)}% p.a.`
      : measure === 'absolute'
        ? position.absolute === null
          ? null
          : formatPercent(position.absolute, 2)
        : position.xirr === null
          ? null
          : formatPercent(position.xirr, 2);
  const actions = [
    {
      key: 'value',
      label: 'Update',
      tip: 'Update value',
      aria: `Update value of ${holding.name}`,
      Icon: RefreshCw,
    },
    {
      key: 'contribution',
      label: 'Add',
      tip: 'Add contribution',
      aria: `Add contribution to ${holding.name}`,
      Icon: Plus,
    },
    {
      key: 'withdraw',
      label: 'Withdraw',
      tip: 'Withdraw or book profit',
      aria: `Withdraw from ${holding.name}`,
      Icon: ArrowDownToLine,
    },
    ...(holding.kind === 'investment'
      ? ([
          {
            key: 'payout',
            label: payoutWord,
            tip: `Record ${payoutWord.toLowerCase()} paid out`,
            aria: `Record ${payoutWord.toLowerCase()} paid out by ${holding.name}`,
            Icon: Landmark,
          },
        ] as const)
      : []),
    {
      key: 'history',
      label: 'History',
      tip: 'View history',
      aria: `Contribution history of ${holding.name}`,
      Icon: History,
    },
    { key: 'edit', label: 'Edit', tip: 'Edit', aria: `Edit ${holding.name}`, Icon: Pencil },
  ] as const;

  const named = !isAccountNumber(holding.name) || !holding.member;
  return (
    <li className={styles.holding} style={{ borderLeftColor: color }}>
      <div className={styles.holdingTop}>
        <div className={styles.holdingName}>
          {/* An account known only by its number is shown by whose it is, with the number below. */}
          <strong>{named ? holding.name : holding.member}</strong>
          <small>
            {named ? holding.member : `A/c ${holding.name}`}
            {holding.units ? ` · ${counted(holding.units.count, holding.units.name)}` : ''}
            {closed ? ' · Closed' : ''}
            {holding.uan ? ` · UAN ${holding.uan}` : ''}
            {holding.scheme ? ` · ${holding.scheme}` : ''}
            {holding.kind === 'pf'
              ? ` · Employee ${formatMoney(holding.employee ?? 0)} · Employer ${formatMoney(holding.employer ?? 0)}`
              : ''}
          </small>
        </div>
        {history.length >= 2 ? (
          <span className={styles.holdingTrend}>
            <TrendLine
              area
              color={position.gain < 0 ? 'var(--loss)' : 'var(--accent)'}
              height={30}
              values={history}
              width={72}
            />
          </span>
        ) : null}
        <div className={styles.holdingValue}>
          <strong>{formatMoney(position.current)}</strong>
          <small className={position.gain < 0 ? ui.loss : ui.gain}>
            {signedMoney(position.gain)}
            {position.absolute === null ? '' : ` · ${formatPercent(position.absolute)}`}
          </small>
        </div>
      </div>
      <dl className={styles.facts}>
        <div>
          <dt>Invested</dt>
          <dd>{formatMoney(position.invested)}</dd>
        </div>
        <div>
          <dt>
            {measure === 'rate'
              ? 'Interest rate'
              : measure === 'absolute'
                ? 'Absolute return'
                : 'XIRR'}
          </dt>
          <dd>{ret ?? '—'}</dd>
        </div>
        {measure === 'xirr' ? (
          <>
            <div>
              <dt>Absolute return</dt>
              <dd>{formatPercent(position.absolute, 2)}</dd>
            </div>
            <div>
              <dt>CAGR</dt>
              <dd>{formatPercent(position.cagr, 2)}</dd>
            </div>
          </>
        ) : null}
        {position.paidOut > 0 ? (
          <div>
            <dt>{payoutWord} received</dt>
            <dd className={ui.gain}>{formatMoney(position.paidOut)}</dd>
          </div>
        ) : null}
        {hasWithdrawals ? (
          <div>
            <dt>Booked profit</dt>
            <dd className={position.booked < 0 ? ui.loss : ui.gain}>
              {signedMoney(position.booked)}
            </dd>
          </div>
        ) : null}
        {holding.payout?.every === IRREGULAR && averageMonthlyPayout(holding) > 0 ? (
          <div>
            <dt>Expected a month</dt>
            <dd>{formatMoney(averageMonthlyPayout(holding))}</dd>
          </div>
        ) : null}
        {holding.maturity ? (
          <div>
            <dt>{holding.maturity <= today ? 'Matured' : 'Matures'}</dt>
            <dd>
              {formatDay(holding.maturity)} {holding.maturity.slice(0, 4)}
            </dd>
          </div>
        ) : null}
        {portfolioShare === null ? null : (
          <div>
            <dt>Share here</dt>
            <dd>{formatPercent(portfolioShare)}</dd>
          </div>
        )}
      </dl>
      <div className={styles.actions}>
        {actions.map(({ key, label, tip, aria, Icon }) => (
          <button
            aria-label={aria}
            className={styles.action}
            data-tip={tip}
            key={key}
            onClick={() => setAction(key)}
            type="button"
          >
            <Icon aria-hidden="true" size={14} />
            <span>{label}</span>
          </button>
        ))}
        <button
          aria-label={`Delete ${holding.name}`}
          className={`${styles.action} ${styles.danger}`}
          data-tip="Delete"
          onClick={remove}
          type="button"
        >
          <Trash2 aria-hidden="true" size={14} />
        </button>
      </div>
      {action === 'value' ? (
        <Modal onClose={close} title={`Update ${holding.name}`}>
          <AmountForm
            button="Save value"
            initial={position.current}
            label="Current value (₹)"
            onSave={(date, value) => {
              const id = crypto.randomUUID();
              commit([
                {
                  type: 'set',
                  collection: 'valuations',
                  id,
                  value: { id, holdingId: holding.id, date, value },
                },
              ]);
              close();
            }}
          />
        </Modal>
      ) : null}
      {action === 'contribution' ? (
        <Modal onClose={close} title={`Add to ${holding.name}`}>
          <ContributionForm holding={holding} onDone={close} />
        </Modal>
      ) : null}
      {action === 'payout' ? (
        <Modal onClose={close} title={`${payoutWord} from ${holding.name}`}>
          <PayoutForm
            expected={holding.payout?.amount}
            label={`${payoutWord} received (₹)`}
            onSave={(date, amount, units) => {
              if (amount > 0) {
                commit(
                  receivedWrites(
                    holding,
                    {
                      id: crypto.randomUUID(),
                      holdingId: holding.id,
                      date,
                      amount,
                      ...(units ? { units } : {}),
                    },
                    amount,
                  ),
                );
              }
              close();
            }}
            units={holding.units}
          />
          <p className={ui.caption}>It's also added to your income in Money.</p>
        </Modal>
      ) : null}
      {action === 'withdraw' ? (
        <Modal onClose={close} title={`Withdraw from ${holding.name}`}>
          <WithdrawForm holding={holding} onDone={close} />
        </Modal>
      ) : null}
      {action === 'history' ? (
        <Modal onClose={close} title={`${holding.name} history`}>
          <HoldingHistory holding={holding} />
        </Modal>
      ) : null}
      {action === 'edit' ? (
        <Modal onClose={close} title={`Edit ${holding.name}`}>
          <HoldingForm initial={holding} kind={holding.kind} onDone={close} />
        </Modal>
      ) : null}
    </li>
  );
}

export function CategoryDialog({
  category,
  onClose,
}: {
  category: CategoryRow;
  onClose: () => void;
}) {
  return (
    <Modal fullScreenOnPhone onClose={onClose} title={category.name} wide>
      <CategoryDetail
        category={category}
        renderHolding={(row, color, share, today) => (
          <HoldingCard
            color={color}
            key={row.holding.id}
            portfolioShare={share}
            row={row}
            today={today}
          />
        )}
      />
    </Modal>
  );
}
