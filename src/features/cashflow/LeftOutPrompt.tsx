import { ArrowDownToLine } from 'lucide-react';
import { useMemo } from 'react';
import { holdingDisplayName } from '../../domain/activity';
import { shiftBalances } from '../../domain/cashflow';
import { leftOutOfBank, type LeftOut } from '../../domain/withdrawnMoney';
import { useTracker } from '../../store/tracker';
import { formatDay, formatMoney } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import { balanceWrites } from '../investments/InValue';
import prompt from './BankGapPrompt.module.css';
import styles from './LeftOutPrompt.module.css';

/**
 * Money taken out of investments that a bank balance typed in later leaves out, so it's being
 * counted as unrecorded spending. One tap adds it to the bank, or says it was spent.
 */
export function LeftOutPrompt({ today }: { today: string }) {
  const data = useTracker((state) => state.data);
  const commit = useTracker((state) => state.commit);
  const canEdit = useTracker((state) => state.canEdit);
  const rows = useMemo(() => leftOutOfBank(data, today), [data, today]);
  if (!canEdit || rows.length === 0) return null;
  const total = rows.reduce((sum, row) => sum + row.withdrawal.amount, 0);
  const settle = ({ withdrawal, months }: LeftOut, add: boolean) =>
    commit([
      {
        type: 'set',
        collection: 'withdrawals',
        id: withdrawal.id,
        value: { ...withdrawal, raised: add ? months : [] },
      },
      ...(add
        ? balanceWrites(shiftBalances(data.monthlyBalances, [{ months, by: withdrawal.amount }]))
        : []),
    ]);

  return (
    <section aria-label="Withdrawals not in the bank" className={prompt.prompt}>
      <div className={prompt.head}>
        <ArrowDownToLine aria-hidden="true" size={18} />
        <strong>{formatMoney(total)} you took out may be missing from your bank balance</strong>
      </div>
      <p className={ui.caption}>
        The bank balance you entered afterwards doesn't seem to include it, so it's counted as
        unrecorded spending. Add it to have it ready to spend or invest.
      </p>
      <ul className={styles.rows}>
        {rows.map((row) => {
          const { id, holdingId, amount, date } = row.withdrawal;
          const holding = data.holdings.find((item) => item.id === holdingId);
          const name = holding ? holdingDisplayName(holding, data.holdings) : 'Investment';
          const what = `${formatMoney(amount)} from ${name}`;
          return (
            <li className={styles.row} key={id}>
              <div>
                <div className={ui.rowTitle}>{name}</div>
                <div className={ui.rowDetail}>
                  {formatMoney(amount)} on {formatDay(date)}
                </div>
              </div>
              <div className={styles.choices}>
                <button
                  aria-label={`Add to bank: ${what}`}
                  className={ui.button}
                  onClick={() => settle(row, true)}
                  type="button"
                >
                  Add to bank
                </button>
                <button
                  aria-label={`It was spent: ${what}`}
                  className={ui.quiet}
                  onClick={() => settle(row, false)}
                  type="button"
                >
                  It was spent
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
