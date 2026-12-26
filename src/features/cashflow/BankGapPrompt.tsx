import { HelpCircle } from 'lucide-react';
import { Link } from 'react-router';
import { holdingLabel } from '../../domain/analytics/positions';
import type { BankGap } from '../../domain/bankGap';
import { useTracker } from '../../store/tracker';
import { formatDay, formatMoney, formatMonth } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import styles from './BankGapPrompt.module.css';

/**
 * In a month's review, when the bank is far from what the records explain: asks about entries
 * that may be the reason, each settled with one tap, then the usual things left out.
 */
export function BankGapPrompt({ gap, month }: { gap: BankGap; month: string }) {
  const commit = useTracker((state) => state.commit);
  const canEdit = useTracker((state) => state.canEdit);
  const missing = gap.direction === 'missing';
  const found = gap.holdings.length + gap.loans.length > 0;
  return (
    <section aria-label="Bank check" className={styles.prompt}>
      <div className={styles.head}>
        <HelpCircle aria-hidden="true" size={18} />
        <strong>
          {missing
            ? `${formatMoney(gap.amount)} left the bank with no record`
            : `The bank has ${formatMoney(gap.amount)} more than expected`}
        </strong>
      </div>
      {missing && gap.usual !== null ? (
        <p className={ui.caption}>
          {gap.usual > 0
            ? `It’s usually about ${formatMoney(gap.usual)}.`
            : 'Earlier months had nothing unrecorded.'}
        </p>
      ) : null}
      {found ? (
        <ul className={ui.list}>
          {gap.holdings.map((row) => (
            <li className={ui.row} key={row.id}>
              <div className={ui.rowMain}>
                <div className={ui.rowTitle}>Was {holdingLabel(row)} paid from the bank?</div>
                <div className={ui.rowDetail}>
                  {formatMoney(row.openingInvested)} on {formatDay(row.date)}
                </div>
              </div>
              {canEdit ? (
                <button
                  aria-label={`Yes, ${holdingLabel(row)} was paid from the bank`}
                  className={ui.quiet}
                  onClick={() =>
                    commit([
                      {
                        type: 'set',
                        collection: 'holdings',
                        id: row.id,
                        value: { ...row, fromBank: true },
                      },
                    ])
                  }
                  type="button"
                >
                  Yes
                </button>
              ) : null}
            </li>
          ))}
          {gap.loans.map((row) => (
            <li className={ui.row} key={row.id}>
              <div className={ui.rowMain}>
                <div className={ui.rowTitle}>Was {row.type} paid into the bank?</div>
                <div className={ui.rowDetail}>
                  {formatMoney(row.principal)} on {formatDay(row.date)}
                </div>
              </div>
              {canEdit ? (
                <button
                  aria-label={`Yes, ${row.type} was paid into the bank`}
                  className={ui.quiet}
                  onClick={() =>
                    commit([
                      {
                        type: 'set',
                        collection: 'loans',
                        id: row.id,
                        value: { ...row, toBank: true },
                      },
                    ])
                  }
                  type="button"
                >
                  Yes
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <p className={ui.caption}>{found ? 'If not, it' : 'It'} may be one of these:</p>
      <ul className={styles.reasons}>
        {missing ? (
          <>
            <li>
              A new investment or deposit. <Link to="/investments">Add it on Wealth</Link>
            </li>
            <li>
              A large expense. <Link to="/cash-flow?add=expense">Add an expense</Link>
            </li>
            <li>
              A credit card bill for an earlier month’s purchases. If those are recorded, there’s
              nothing to add, but reviewing {formatMonth(month)} counts this gap as spending again.
            </li>
          </>
        ) : (
          <>
            <li>
              Income not recorded yet. <Link to="/cash-flow?add=income">Add income</Link>
            </li>
            <li>
              Money taken out of an investment. <Link to="/investments">Record it on Wealth</Link>
            </li>
            <li>
              A loan received. <Link to="/debts">Add it on Loans</Link>
            </li>
            <li>Card purchases recorded this month whose bill isn’t paid yet.</li>
          </>
        )}
      </ul>
    </section>
  );
}
