import { formatDay, formatMoney } from '../../ui/format';
import type { ParsedStatement } from '../../domain/statement';
import { FileText } from 'lucide-react';
import ui from '../../ui/ui.module.css';
import styles from './ImportStatement.module.css';

/** What was read from the file, and whether it adds up. */
export function StatementChecks({
  card,
  name,
  parsed,
  recorded,
  onBack,
}: {
  card: boolean;
  name: string;
  parsed: ParsedStatement;
  /** How many lines are saved already. */
  recorded: number;
  onBack: () => void;
}) {
  const balance = parsed.balance;
  return (
    <section aria-label="Statement" className={styles.summary}>
      <div className={styles.summaryHead}>
        <FileText aria-hidden="true" size={18} />
        <div>
          <strong>{name}</strong>
          <span className={ui.caption}>
            {parsed.from && parsed.to
              ? `${formatDay(parsed.from)} ${parsed.from.slice(0, 4)} to ${formatDay(parsed.to)} ${parsed.to.slice(0, 4)}`
              : ''}{' '}
            · {parsed.lines.length} transactions
          </span>
        </div>
        <button className={ui.textButton} onClick={onBack} type="button">
          Change file
        </button>
      </div>
      <ul className={styles.checklist}>
        <li
          data-tone={
            balance === null ? 'neutral' : balance.mismatches.length === 0 ? 'good' : 'watch'
          }
        >
          {balance === null
            ? card
              ? `Purchases total ${formatMoney(parsed.lines.filter((line) => line.direction === 'out').reduce((sum, line) => sum + line.amount, 0))}: compare it with the statement’s total spends.`
              : 'This statement has no running balance to check amounts against.'
            : balance.mismatches.length === 0
              ? `Every amount agrees with the statement’s running balance.`
              : `${balance.mismatches.length} line${balance.mismatches.length === 1 ? '' : 's'} (${balance.mismatches.slice(0, 5).join(', ')}${balance.mismatches.length > 5 ? '…' : ''}) don’t follow from the balance before. A row may be missing or misread: compare with the statement before adding.`}
        </li>
        <li data-tone={parsed.problems.length === 0 ? 'good' : 'watch'}>
          {parsed.problems.length === 0 ? (
            'Every row was read.'
          ) : (
            <details>
              <summary>
                {parsed.problems.length} row{parsed.problems.length === 1 ? '' : 's'} couldn’t be
                read
              </summary>
              <ul className={styles.problems}>
                {parsed.problems.slice(0, 50).map((problem) => (
                  <li key={problem.line}>
                    <strong>Line {problem.line}:</strong> {problem.reason}
                    <span>{problem.text}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </li>
        {recorded > 0 ? (
          <li data-tone="neutral">
            {recorded} already recorded, left out so they don’t count twice.
          </li>
        ) : null}
      </ul>
    </section>
  );
}
