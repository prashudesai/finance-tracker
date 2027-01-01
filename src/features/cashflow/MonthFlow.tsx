import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { leftInMonth } from '../../domain/analytics/netWorth';
import { nextMonth, previousMonth } from '../../domain/calendar';
import { formatMoney, formatMonth, formatShortMonth } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import styles from './MonthFlow.module.css';
import { CountUp } from '../../ui/CountUp';

interface Part {
  label: string;
  amount: number;
  color: string;
}

/** How far a finger must travel sideways before it counts as a swipe. */
const SWIPE = 50;

/**
 * The month as a flow. What's left leads: the bank balance the month started with, and income,
 * withdrawals and loans that came in, less what went out. Then what came in and went out, and
 * one bar showing how it was split. Swipe it, or use the arrows, to move between months; the
 * whole page follows.
 */
export function MonthFlow({
  income,
  spent,
  repaid,
  unrecorded,
  invested,
  returned = 0,
  borrowed = 0,
  explainer,
  flow,
  bank = null,
  started = null,
  onBank,
  stepper = true,
  picker = false,
  month,
  current,
  earliest,
  onMonth,
}: {
  /** The month shown, the running month, and the oldest that can be chosen. */
  month: string;
  current: string;
  earliest: string;
  onMonth: (month: string) => void;
  income: number;
  /** Recorded spending, loan repayments left out. */
  spent: number;
  /** Loan EMIs and part payments, which leave the bank but aren't spending. */
  repaid: number;
  unrecorded: number;
  invested: number;
  /** Taken out of investments into the bank: money back, not income. */
  returned?: number;
  /** A loan paid into the bank this month: money in, owed back, not income. */
  borrowed?: number;
  explainer: ReactNode;
  /** A chart of where the money went, in place of the rows; drawn when opened. */
  flow?: (open: boolean) => ReactNode;
  /**
   * The household's money in the bank at the end of the month, or so far in this one: what's
   * left to spend or invest. Null without a balance, or for one person, whose own money in and
   * out is all there is to go by.
   */
  bank?: number | null;
  /** The bank balance the month started with. */
  started?: number | null;
  /** Opens the bank balances. Left out for one person's view, as the bank is the household's. */
  onBank?: () => void;
  /** The month arrows and picker; wide screens pick the month in the page header instead. */
  stepper?: boolean;
  /** Just the month's name, tapped to pick one; swiping the card still moves a month. */
  picker?: boolean;
}) {
  const [flowOpen, setFlowOpen] = useState(false);
  const balance = income + returned + borrowed - spent - repaid - unrecorded - invested;
  const outgoing: Part[] = [
    { label: 'Spent', amount: spent, color: 'var(--series-expense)' },
    ...(unrecorded > 0
      ? [{ label: 'Unrecorded spending', amount: unrecorded, color: 'var(--debt)' }]
      : []),
    ...(repaid > 0 ? [{ label: 'Loan EMIs', amount: repaid, color: 'var(--loss)' }] : []),
    { label: 'Invested from the bank', amount: invested, color: 'var(--scenario-base)' },
  ];
  const parts: Part[] = [
    ...outgoing,
    ...(balance > 0
      ? [{ label: 'Left over', amount: balance, color: 'var(--series-income)' }]
      : []),
  ];
  const share = (amount: number) => (income > 0 ? amount / income : 0);
  const percent = (amount: number) => `${Math.round(share(amount) * 100)}%`;
  const total = Math.max(income + returned + borrowed, spent + repaid + unrecorded + invested, 1);
  // More going out than the bank held is said in words, as the bank never shows below zero.
  const { left, short } = leftInMonth({ started, now: bank }, balance);
  const cameIn = [
    ...(income > 0 ? [`${formatMoney(income)} income`] : []),
    ...(returned > 0 ? [`${formatMoney(returned)} from investments`] : []),
    ...(borrowed > 0 ? [`${formatMoney(borrowed)} loan`] : []),
  ];
  const before = month > earliest ? previousMonth(month) : null;
  const after = month < current ? nextMonth(month) : null;
  const start = useRef<{ x: number; y: number } | null>(null);

  return (
    <section
      aria-label="Selected month"
      className={`${ui.hero} ${styles.flow}`}
      onTouchEnd={(event) => {
        const touch = event.changedTouches[0];
        const from = start.current;
        start.current = null;
        if (!touch || !from) return;
        const dx = touch.clientX - from.x;
        // Sideways and far enough, so scrolling the page isn't taken for a swipe.
        if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(touch.clientY - from.y) * 1.5) return;
        if (dx < 0 && after) onMonth(after);
        if (dx > 0 && before) onMonth(before);
      }}
      onTouchStart={(event) => {
        const touch = event.touches[0];
        start.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
      }}
    >
      {picker && !stepper ? (
        <div className={styles.pickRow}>
          <label className={styles.pick}>
            <strong aria-live="polite">{formatMonth(month)}</strong>
            <ChevronDown aria-hidden="true" size={16} />
            <input
              aria-label="Month"
              max={current}
              min={earliest}
              onChange={(event) => {
                const picked = event.target.value;
                if (picked && picked >= earliest && picked <= current) onMonth(picked);
              }}
              type="month"
              value={month}
            />
          </label>
          {/* Swiping the card works too; the arrows show that other months are there. */}
          <span className={styles.arrows}>
            <button
              aria-label={before ? `Previous month, ${formatMonth(before)}` : 'No earlier month'}
              className={styles.arrow}
              disabled={!before}
              onClick={() => before && onMonth(before)}
              type="button"
            >
              <ChevronLeft aria-hidden="true" size={18} />
            </button>
            <button
              aria-label={after ? `Next month, ${formatMonth(after)}` : 'No later month'}
              className={styles.arrow}
              disabled={!after}
              onClick={() => after && onMonth(after)}
              type="button"
            >
              <ChevronRight aria-hidden="true" size={18} />
            </button>
          </span>
        </div>
      ) : null}
      {stepper ? (
        <div className={styles.months}>
          <button
            aria-label={before ? `Previous month, ${formatMonth(before)}` : 'No earlier month'}
            className={styles.step}
            disabled={!before}
            onClick={() => before && onMonth(before)}
            type="button"
          >
            <ChevronLeft aria-hidden="true" size={16} />
            {before ? formatShortMonth(before) : ''}
          </button>
          {/* Tapping the month opens the phone's own month picker, to jump straight to one. */}
          <label className={styles.pick}>
            <strong aria-live="polite">{formatMonth(month)}</strong>
            <ChevronDown aria-hidden="true" size={16} />
            <input
              aria-label="Month"
              max={current}
              min={earliest}
              onChange={(event) => {
                const picked = event.target.value;
                if (picked && picked >= earliest && picked <= current) onMonth(picked);
              }}
              type="month"
              value={month}
            />
          </label>
          <button
            aria-label={after ? `Next month, ${formatMonth(after)}` : 'No later month'}
            className={styles.step}
            disabled={!after}
            onClick={() => after && onMonth(after)}
            type="button"
          >
            {after ? formatShortMonth(after) : ''}
            <ChevronRight aria-hidden="true" size={16} />
          </button>
        </div>
      ) : null}
      <div className={styles.head}>
        <div className={styles.figures}>
          <div className={styles.figure}>
            <span className={styles.label}>
              {month === current
                ? 'Left so far this month'
                : bank === null
                  ? 'Left over'
                  : 'Left at month end'}
            </span>
            <strong className={styles.balance} data-negative={left < 0 || undefined}>
              <CountUp format={formatMoney} value={left} />
            </strong>
          </div>
          {/* What's left counts what the bank already held, so that's named beside it. */}
          {onBank && (bank === null || started !== null) ? (
            <button className={styles.bank} onClick={onBank} type="button">
              <span className={styles.label}>
                {bank === null ? 'Without your bank balance' : 'Started with'}
              </span>
              <strong>{bank === null ? 'Add it' : formatMoney(started ?? 0)}</strong>
            </button>
          ) : null}
        </div>
        {short > 0 ? (
          <span className={styles.sub}>
            {formatMoney(short)} more went out than the bank had. Check the opening balance, and for
            income that isn't recorded.
          </span>
        ) : null}
        {flow ? null : (
          <span className={styles.sub}>
            {income > 0
              ? balance >= 0
                ? `${percent(balance)} of ${formatMoney(income)} income left after spending, EMIs and investing`
                : `${formatMoney(-balance)} more went out than came in`
              : 'No income recorded for this month yet'}
          </span>
        )}
      </div>

      {income > 0 || spent > 0 ? (
        <div aria-hidden="true" className={styles.bar}>
          {parts.map((part) =>
            part.amount > 0 ? (
              <span
                key={part.label}
                style={{ background: part.color, flexGrow: part.amount / total }}
              />
            ) : null,
          )}
        </div>
      ) : null}

      {flow ? (
        <>
          {cameIn.length > 0 ? (
            <p className={styles.returned}>Came in: {cameIn.join(' + ')}</p>
          ) : null}
          <ul className={styles.legend}>
            {outgoing
              .filter((part) => part.amount > 0)
              .map((part) => (
                <li key={part.label}>
                  <i style={{ background: part.color }} />
                  {part.label.replace(' from the bank', '').replace(' spending', '')}{' '}
                  {formatMoney(part.amount)}
                </li>
              ))}
          </ul>
          {income > 0 || spent > 0 ? (
            <button
              aria-expanded={flowOpen}
              className={styles.more}
              onClick={() => setFlowOpen(!flowOpen)}
              type="button"
            >
              {flowOpen ? 'Hide the flow' : 'See where it went'}{' '}
              <ChevronRight
                aria-hidden="true"
                className={styles.moreIcon}
                data-open={flowOpen || undefined}
                size={16}
              />
            </button>
          ) : null}
          {flow(flowOpen)}
        </>
      ) : (
        <ol className={styles.rows}>
          <li className={styles.income}>
            <span className={styles.sign}>+</span>
            <span className={styles.name}>Income recorded</span>
            <span className={styles.amount}>{formatMoney(income)}</span>
          </li>
          {returned > 0 ? (
            <li className={styles.income}>
              <span className={styles.sign}>+</span>
              <span className={styles.name}>From investments</span>
              <span className={styles.amount}>{formatMoney(returned)}</span>
            </li>
          ) : null}
          {borrowed > 0 ? (
            <li className={styles.income}>
              <span className={styles.sign}>+</span>
              <span className={styles.name}>Loan received</span>
              <span className={styles.amount}>{formatMoney(borrowed)}</span>
            </li>
          ) : null}
          {outgoing.map((part) => (
            <li key={part.label}>
              <span className={styles.sign} style={{ background: part.color }}>
                −
              </span>
              <span className={styles.name}>
                {part.label}
                {income > 0 ? <small>{percent(part.amount)}</small> : null}
              </span>
              <span className={styles.amount}>{formatMoney(part.amount)}</span>
            </li>
          ))}
          <li className={styles.total}>
            <span className={styles.sign} style={{ background: 'var(--series-income)' }}>
              =
            </span>
            <span className={styles.name}>Left over</span>
            <span className={styles.amount}>{formatMoney(balance)}</span>
          </li>
        </ol>
      )}
      {flow ? null : explainer}
    </section>
  );
}
