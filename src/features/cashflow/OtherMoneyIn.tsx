import { ArrowDownToLine, Landmark } from 'lucide-react';
import type { TrackerData } from '../../data/repository';
import { holdingDisplayName } from '../../domain/activity';
import { trackingStart } from '../../domain/analytics/flows';
import { formatDay, formatMoney } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import styles from './OtherMoneyIn.module.css';

interface Row {
  id: string;
  date: string;
  amount: number;
  title: string;
  detail: string;
  loan: boolean;
}

/** A loan's name: its type, with "loan" added when the type doesn't say it. */
const loanName = (type: string) => (/loan/i.test(type) ? type : `${type} loan`);

/**
 * Money that reached the bank in a month without being income, listed under it: taken out of
 * investments, which was the household's already, or a loan paid into the bank, which is owed
 * back. Each is changed or removed where it was recorded.
 */
export function OtherMoneyIn({ data, month }: { data: TrackerData; month: string }) {
  const byId = new Map(data.holdings.map((holding) => [holding.id, holding]));
  const since = trackingStart(data);
  const rows: Row[] = data.withdrawals
    .filter((row) => row.date.startsWith(month) && byId.has(row.holdingId))
    .map((row) => {
      const holding = byId.get(row.holdingId);
      return {
        id: row.id,
        date: row.date,
        amount: row.amount,
        title: holding ? holdingDisplayName(holding, data.holdings) : 'Investment',
        detail: 'Withdrawn',
        loan: false,
      };
    });
  // Loans count from when tracking began, as the bank check counts them.
  if (since !== null && month >= since) {
    for (const loan of data.loans) {
      if (!loan.toBank) continue;
      const name = loanName(loan.type);
      if (loan.date.startsWith(month)) {
        rows.push({
          id: loan.id,
          date: loan.date,
          amount: loan.principal,
          title: name,
          detail: 'Loan received',
          loan: true,
        });
      }
      for (const change of loan.changes) {
        if (change.type === 'topup' && change.amount && change.date.startsWith(month)) {
          rows.push({
            id: change.id,
            date: change.date,
            amount: change.amount,
            title: name,
            detail: 'Top-up received',
            loan: true,
          });
        }
      }
    }
  }
  if (rows.length === 0) return null;
  rows.sort((a, b) => b.date.localeCompare(a.date));
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  const loans = rows.some((row) => row.loan);
  const withdrawals = rows.some((row) => !row.loan);
  const title =
    loans && withdrawals ? 'Other money in' : loans ? 'Loans received' : 'From investments';

  return (
    <div aria-label={title} className={styles.block} role="group">
      <div className={ui.split}>
        <strong className={styles.title}>{title}</strong>
        <strong>{formatMoney(total)}</strong>
      </div>
      <ul className={ui.list}>
        {rows.map((row) => (
          <li className={ui.row} key={row.id}>
            <span aria-hidden="true" className={styles.icon}>
              {row.loan ? <Landmark size={16} /> : <ArrowDownToLine size={16} />}
            </span>
            <div className={ui.rowMain}>
              <div className={ui.rowTitle}>{row.title}</div>
              <div className={ui.rowDetail}>
                {row.detail} · {formatDay(row.date)}
              </div>
            </div>
            <span className={ui.amount}>{formatMoney(row.amount)}</span>
          </li>
        ))}
      </ul>
      <p className={ui.caption}>
        {withdrawals && loans
          ? "Money back from investments and loans paid into the bank aren't counted as income."
          : loans
            ? "Paid into the bank, but owed back, so it's not counted as income."
            : "Money back from investments, so it's not counted as income."}{' '}
        Change or remove it on the{' '}
        {withdrawals && loans ? 'holding or loan' : loans ? 'loan' : 'holding'}.
      </p>
    </div>
  );
}
