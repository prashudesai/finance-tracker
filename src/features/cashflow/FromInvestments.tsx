import { ArrowDownToLine } from 'lucide-react';
import type { TrackerData } from '../../data/repository';
import { holdingDisplayName } from '../../domain/activity';
import { formatDay, formatMoney } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import styles from './FromInvestments.module.css';

/**
 * Money taken out of investments in a month, listed under income because it reached the
 * bank, but kept apart from it: it was the household's money already, so it isn't income.
 * Each is changed or removed on its holding.
 */
export function FromInvestments({ data, month }: { data: TrackerData; month: string }) {
  const byId = new Map(data.holdings.map((holding) => [holding.id, holding]));
  const rows = data.withdrawals
    .filter((row) => row.date.startsWith(month) && byId.has(row.holdingId))
    .sort((a, b) => b.date.localeCompare(a.date));
  if (rows.length === 0) return null;
  const total = rows.reduce((sum, row) => sum + row.amount, 0);

  return (
    <div aria-label="From investments" className={styles.block} role="group">
      <div className={ui.split}>
        <strong className={styles.title}>From investments</strong>
        <strong>{formatMoney(total)}</strong>
      </div>
      <ul className={ui.list}>
        {rows.map((row) => {
          const holding = byId.get(row.holdingId);
          return (
            <li className={ui.row} key={row.id}>
              <span aria-hidden="true" className={styles.icon}>
                <ArrowDownToLine size={16} />
              </span>
              <div className={ui.rowMain}>
                <div className={ui.rowTitle}>
                  {holding ? holdingDisplayName(holding, data.holdings) : 'Investment'}
                </div>
                <div className={ui.rowDetail}>Withdrawn · {formatDay(row.date)}</div>
              </div>
              <span className={ui.amount}>{formatMoney(row.amount)}</span>
            </li>
          );
        })}
      </ul>
      <p className={ui.caption}>
        Money back from investments, so it&apos;s not counted as income. Change or remove it on the
        holding.
      </p>
    </div>
  );
}
