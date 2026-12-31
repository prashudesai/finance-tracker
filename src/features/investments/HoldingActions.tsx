import { ArrowDownToLine, History, Landmark, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { RecordWrite } from '../../data/repository';
import { isAccountNumber } from '../../domain/activity';
import type { CategoryRow, PositionRow } from '../../domain/analytics/positions';
import { shiftBalances } from '../../domain/cashflow';
import { averageMonthlyPayout, returnMeasure, valueHistory } from '../../domain/holdings';
import { IRREGULAR } from '../../schema/holdings';
import { useSettings, useTracker } from '../../store/tracker';
import { formatDay, formatMoney, formatPercent, signedMoney } from '../../ui/format';
import { Modal } from '../../ui/Modal';
import { TrendLine } from '../../ui/TrendLine';
import ui from '../../ui/ui.module.css';
import { CategoryDetail } from './CategoryDetail';
import styles from './CategoryDetail.module.css';
import { AmountForm, ContributionForm, PayoutForm } from './HoldingEntryForms';
import { HoldingForm } from './HoldingForm';
import { HoldingHistory } from './HoldingHistory';
import { balanceWrites } from './InValue';
import { counted, receivedWrites } from './payouts';
import { WithdrawForm } from './WithdrawForm';

type Action = 'value' | 'contribution' | 'withdraw' | 'history' | 'edit' | 'payout';

/** One holding with its figures and actions: a card in a list, or the page's lead when it's alone. */
function HoldingCard({
  row,
  color,
  portfolioShare,
  today,
  alone,
}: {
  row: PositionRow;
  color: string;
  portfolioShare: number | null;
  today: string;
  alone: boolean;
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
      // Bank balances its withdrawals raised come back down with them.
      ...balanceWrites(
        shiftBalances(
          data.monthlyBalances,
          data.withdrawals
            .filter((item) => item.holdingId === holding.id)
            .map((item) => ({ months: item.raised, by: -item.amount })),
        ),
      ),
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
  const title = named ? holding.name : holding.member;
  const about = (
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
  );
  const details = (
    <>
      <dl className={alone ? styles.heroFacts : styles.facts}>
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
        {/* On its own page, the payouts have their own section below. */}
        {position.paidOut > 0 && !alone ? (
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
    </>
  );

  if (alone) {
    return (
      <section aria-label={`${title} value`} className={`${ui.hero} ${styles.hero}`}>
        <div className={styles.holdingName}>
          <strong>{title}</strong>
          {about}
        </div>
        <strong className={styles.heroValue}>{formatMoney(position.current)}</strong>
        <span className={position.gain < 0 ? styles.heroLoss : styles.heroGain}>
          {signedMoney(position.gain)}
          {position.absolute === null ? '' : ` · ${formatPercent(position.absolute)}`}
          <span className={styles.heroNote}> overall gain</span>
        </span>
        {details}
      </section>
    );
  }
  return (
    <li className={styles.holding} style={{ borderLeftColor: color }}>
      <div className={styles.holdingTop}>
        <div className={styles.holdingName}>
          {/* An account known only by its number is shown by whose it is, with the number below. */}
          <strong>{title}</strong>
          {about}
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
      {details}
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
        renderHolding={(row, color, share, today, alone) => (
          <HoldingCard
            alone={alone}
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
