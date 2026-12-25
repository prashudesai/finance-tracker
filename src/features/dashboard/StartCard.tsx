import { Check, ChevronRight, X } from 'lucide-react';
import { SETUP_BASICS, setupProgress, type SetupBasic } from '../../domain/setup';
import { useSaveSettings, useTracker } from '../../store/tracker';
import ui from '../../ui/ui.module.css';
import styles from './StartCard.module.css';

const ROWS: Record<SetupBasic, { title: string; text: string }> = {
  cash: { title: 'Income and spending', text: 'Import a statement, or add them by hand' },
  investment: { title: 'What you own', text: 'Funds, deposits, PF, PPF and NPS' },
  balance: { title: 'Bank balance', text: 'What’s in the bank today' },
};

/** What's still missing after setup was skipped or cut short, until it's done or put away. */
export function StartCard({ onOpen }: { onOpen: (basic: SetupBasic) => void }) {
  const data = useTracker((state) => state.data);
  const save = useSaveSettings();
  const progress = setupProgress(data);
  const done = SETUP_BASICS.filter((key) => progress[key]).length;

  return (
    <section aria-label="Finish setting up" className={ui.card}>
      <div className={ui.cardHeader}>
        <div>
          <h2 className={ui.cardTitle}>{done === 0 ? 'Start here' : 'Finish setting up'}</h2>
          <div className={ui.caption}>
            {done === 0
              ? 'Three things, and Home shows your net worth and month.'
              : `${done} of ${SETUP_BASICS.length} done`}
          </div>
        </div>
        <button
          aria-label="Hide setup"
          className={ui.iconButton}
          onClick={() => save({ setupHidden: true })}
          type="button"
        >
          <X aria-hidden="true" size={18} />
        </button>
      </div>
      <ul className={styles.rows}>
        {SETUP_BASICS.map((key) => (
          <li key={key}>
            {progress[key] ? (
              <div className={styles.row} data-done>
                <span className={styles.mark}>
                  <Check aria-label="Done" size={14} />
                </span>
                <strong>{ROWS[key].title}</strong>
              </div>
            ) : (
              <button className={styles.row} onClick={() => onOpen(key)} type="button">
                <span className={styles.mark} />
                <span className={styles.text}>
                  <strong>{ROWS[key].title}</strong>
                  <small>{ROWS[key].text}</small>
                </span>
                <ChevronRight aria-hidden="true" size={18} />
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
