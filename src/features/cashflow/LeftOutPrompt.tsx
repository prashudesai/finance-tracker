import { ArrowDownToLine } from 'lucide-react';
import { useMemo } from 'react';
import type { RecordWrite } from '../../data/repository';
import { holdingDisplayName } from '../../domain/activity';
import { loanName, loansLeftOut, settleLoan } from '../../domain/borrowedMoney';
import { shiftBalances } from '../../domain/cashflow';
import { leftOutOfBank } from '../../domain/withdrawnMoney';
import { useTracker } from '../../store/tracker';
import { formatDay, formatMoney } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import { balanceWrites } from '../investments/InValue';
import prompt from './BankGapPrompt.module.css';
import styles from './LeftOutPrompt.module.css';

interface Row {
  id: string;
  name: string;
  amount: number;
  date: string;
  /** The bank balances to add it to. */
  months: string[];
  /** The answer that leaves the bank as it is. */
  no: string;
  /** The withdrawal or loan once it's settled. */
  settled: (add: boolean) => RecordWrite;
}

/**
 * Money taken out of investments or borrowed that the bank balance leaves out, so it isn't
 * there to spend or invest. One tap adds it to the bank, or says it went elsewhere.
 */
export function LeftOutPrompt({ today }: { today: string }) {
  const data = useTracker((state) => state.data);
  const commit = useTracker((state) => state.commit);
  const canEdit = useTracker((state) => state.canEdit);
  const rows = useMemo<Row[]>(
    () => [
      ...loansLeftOut(data, today).map((row) => ({
        id: row.id,
        name: row.topup ? `${loanName(row.loan.type)} top-up` : loanName(row.loan.type),
        amount: row.amount,
        date: row.date,
        months: row.months,
        no: row.toBank ? 'It was spent' : 'Went elsewhere',
        settled: (add: boolean): RecordWrite => ({
          type: 'set',
          collection: 'loans',
          id: row.loan.id,
          value: settleLoan(row, add),
        }),
      })),
      ...leftOutOfBank(data, today).map(({ withdrawal, months }) => {
        const holding = data.holdings.find((item) => item.id === withdrawal.holdingId);
        return {
          id: withdrawal.id,
          name: holding ? holdingDisplayName(holding, data.holdings) : 'Investment',
          amount: withdrawal.amount,
          date: withdrawal.date,
          months,
          no: 'It was spent',
          settled: (add: boolean): RecordWrite => ({
            type: 'set',
            collection: 'withdrawals',
            id: withdrawal.id,
            value: { ...withdrawal, raised: add ? months : [] },
          }),
        };
      }),
    ],
    [data, today],
  );
  if (!canEdit || rows.length === 0) return null;
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  const settle = ({ settled, months, amount }: Row, add: boolean) =>
    commit([
      settled(add),
      ...(add ? balanceWrites(shiftBalances(data.monthlyBalances, [{ months, by: amount }])) : []),
    ]);

  return (
    <section aria-label="Money not in the bank" className={prompt.prompt}>
      <div className={prompt.head}>
        <ArrowDownToLine aria-hidden="true" size={18} />
        <strong>{formatMoney(total)} may be missing from your bank balance</strong>
      </div>
      <p className={ui.caption}>
        You took this money out or borrowed it, but the bank balance doesn't seem to include it. Add
        it to have it ready to spend or invest.
      </p>
      <ul className={styles.rows}>
        {rows.map((row) => {
          const what = `${formatMoney(row.amount)} from ${row.name}`;
          return (
            <li className={styles.row} key={row.id}>
              <div>
                <div className={ui.rowTitle}>{row.name}</div>
                <div className={ui.rowDetail}>
                  {formatMoney(row.amount)} on {formatDay(row.date)}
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
                  aria-label={`${row.no}: ${what}`}
                  className={ui.quiet}
                  onClick={() => settle(row, false)}
                  type="button"
                >
                  {row.no}
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
