import { useMemo, useState } from 'react';
import { reviewList, reviewWrites } from '../../domain/monthReviews';
import { useTracker } from '../../store/tracker';
import { formatMoney, formatMonth, localDate } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import styles from './ReviewMonths.module.css';

/** As many as one Undo can take back: each month saves up to two records. */
const AT_ONCE = 24;

/** Every month waiting for a review. Ordinary ones are ticked off together; the rest open. */
export function ReviewMonths({ onOpen }: { onOpen: (month: string) => void }) {
  const data = useTracker((state) => state.data);
  const commit = useTracker((state) => state.commit);
  const canEdit = useTracker((state) => state.canEdit);
  const today = localDate();
  const { ready, gaps, needBalance } = useMemo(() => reviewList(data, today), [data, today]);
  const [left, setLeft] = useState<string[]>([]);
  const shown = ready.slice(0, AT_ONCE);
  const picked = shown.filter(({ month }) => !left.includes(month));
  const saved = picked.reduce((sum, row) => sum + row.unrecorded, 0);

  if (ready.length + gaps.length + needBalance.length === 0) {
    return <p className={ui.empty}>Every month is reviewed.</p>;
  }

  const openButton = (month: string, label: string) => (
    <button
      aria-label={`${label}: ${formatMonth(month)}`}
      className={ui.quiet}
      onClick={() => onOpen(month)}
      type="button"
    >
      {label}
    </button>
  );

  return (
    <div className={ui.page}>
      {ready.length > 0 ? (
        <section className={styles.group}>
          <h3 className={styles.title}>Nothing unusual</h3>
          <p className={ui.caption}>
            Untick a month to leave it for later. Spending nobody recorded, worked out from the bank
            balances, is saved as an expense for its month.
          </p>
          <ul className={ui.list}>
            {shown.map(({ month, unrecorded }) => (
              <li className={ui.row} key={month}>
                <label className={styles.pick}>
                  <input
                    checked={!left.includes(month)}
                    disabled={!canEdit}
                    onChange={(event) =>
                      setLeft(
                        event.target.checked
                          ? left.filter((key) => key !== month)
                          : [...left, month],
                      )
                    }
                    type="checkbox"
                  />
                  <span className={ui.rowMain}>
                    <span className={ui.rowTitle}>{formatMonth(month)}</span>
                    <span className={ui.rowDetail}>
                      {unrecorded > 0
                        ? `${formatMoney(unrecorded)} unrecorded spending`
                        : 'Everything is recorded'}
                    </span>
                  </span>
                </label>
                {openButton(month, 'Open')}
              </li>
            ))}
          </ul>
          {canEdit ? (
            <div className={styles.confirm}>
              <span className={ui.caption}>
                {saved > 0 ? `Saves ${formatMoney(saved)} as expenses. ` : ''}
                {ready.length > shown.length
                  ? `The latest ${shown.length} of ${ready.length}; the rest come next.`
                  : ''}
              </span>
              <button
                className={ui.button}
                disabled={picked.length === 0}
                onClick={() => {
                  commit(picked.flatMap(({ month }) => reviewWrites(data, month, today)));
                  setLeft([]);
                }}
                type="button"
              >
                Mark {picked.length} month{picked.length === 1 ? '' : 's'} reviewed
              </button>
            </div>
          ) : null}
        </section>
      ) : null}
      {gaps.length > 0 ? (
        <section className={styles.group}>
          <h3 className={styles.title}>Worth a look first</h3>
          <p className={ui.caption}>
            The bank balance is far from what the records explain. Open the month to see what may be
            behind it.
          </p>
          <ul className={ui.list}>
            {gaps.map(({ month, direction, amount }) => (
              <li className={ui.row} key={month}>
                <div className={ui.rowMain}>
                  <div className={ui.rowTitle}>{formatMonth(month)}</div>
                  <div className={ui.rowDetail}>
                    {formatMoney(amount)}{' '}
                    {direction === 'missing' ? 'left without a record' : 'more than expected'}
                  </div>
                </div>
                {openButton(month, 'Check')}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {needBalance.length > 0 ? (
        <section className={styles.group}>
          <h3 className={styles.title}>Needs a bank balance</h3>
          <ul className={ui.list}>
            {needBalance.map((month) => (
              <li className={ui.row} key={month}>
                <div className={ui.rowMain}>
                  <div className={ui.rowTitle}>{formatMonth(month)}</div>
                </div>
                {openButton(month, 'Enter it')}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
