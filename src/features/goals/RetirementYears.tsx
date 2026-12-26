import { Fragment } from 'react';
import type { planRetirement } from '../../domain/retirement';
import { formatAmount } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import styles from './Goals.module.css';

/** The plan one financial year at a time: a list on a phone, a table on a wider screen. */
export function RetirementYears({
  plan,
  each,
  phone,
  ageAt,
  monthLabel,
  fySpan,
}: {
  plan: ReturnType<typeof planRetirement>;
  each: boolean;
  phone: boolean;
  ageAt: (months: number) => number;
  monthLabel: (months: number) => string;
  fySpan: (row: { start: number; months: number }) => string;
}) {
  return (
    <details className={ui.fold}>
      <summary>Year by year</summary>
      <p className={ui.caption}>
        From this month on. Your fund today already includes everything put in so far.
      </p>
      {phone ? (
        <ul className={ui.list}>
          {plan.years.map((row) => (
            <Fragment key={row.start}>
              {row.start === plan.monthsToRetire && row.retired ? (
                <li className={styles.milestone}>
                  Retire in {monthLabel(row.start)} at {ageAt(row.start)}, with{' '}
                  {formatAmount(plan.fundAtRetirement)}
                </li>
              ) : null}
              <li className={ui.row}>
                <div className={ui.rowMain}>
                  <div className={ui.rowTitle}>
                    {fySpan(row)}
                    <span className={ui.caption}> · age {ageAt(row.start)}</span>
                  </div>
                  <div className={ui.rowDetail}>
                    {row.retired
                      ? `${row.payouts > 0 ? `Pays ${formatAmount(row.payouts)} · ` : ''}Takes ${formatAmount(row.withdrawn)} · grows ${formatAmount(row.growth)}`
                      : `Adds ${formatAmount(row.added)} · grows ${formatAmount(row.growth)}`}
                    {row.unpaid > 0 ? ` · ${formatAmount(row.unpaid)} not covered` : ''}
                  </div>
                </div>
                <span className={ui.amount}>{formatAmount(row.fundEnd)}</span>
              </li>
            </Fragment>
          ))}
        </ul>
      ) : (
        <div aria-label="Scrollable table" className={ui.tableWrap} role="group" tabIndex={0}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Financial year · age</th>
                <th className={ui.numeric}>Fund at start</th>
                <th className={ui.numeric}>Added</th>
                <th className={ui.numeric}>Growth</th>
                {each ? <th className={ui.numeric}>Payouts</th> : null}
                <th className={ui.numeric}>{each ? 'Sold' : 'Taken out'}</th>
                <th className={ui.numeric}>Fund at end</th>
                <th className={ui.numeric}>Expenses</th>
              </tr>
            </thead>
            <tbody>
              {plan.years.map((row) => (
                <Fragment key={row.start}>
                  {row.start === plan.monthsToRetire && row.retired ? (
                    <tr className={styles.milestoneRow}>
                      <td colSpan={each ? 8 : 7}>
                        Retire in {monthLabel(row.start)} at {ageAt(row.start)}, with{' '}
                        {formatAmount(plan.fundAtRetirement)}
                      </td>
                    </tr>
                  ) : null}
                  <tr>
                    <td>
                      {fySpan(row)} · age {ageAt(row.start)}
                    </td>
                    <td className={ui.numeric}>{formatAmount(row.fundStart)}</td>
                    <td className={ui.numeric}>{formatAmount(row.added)}</td>
                    <td className={ui.numeric}>{formatAmount(row.growth)}</td>
                    {each ? <td className={ui.numeric}>{formatAmount(row.payouts)}</td> : null}
                    <td className={ui.numeric}>{formatAmount(row.withdrawn)}</td>
                    <td className={ui.numeric}>{formatAmount(row.fundEnd)}</td>
                    <td className={ui.numeric}>
                      {formatAmount(row.expenses)}
                      {row.unpaid > 0 ? ` (${formatAmount(row.unpaid)} not covered)` : ''}
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}
