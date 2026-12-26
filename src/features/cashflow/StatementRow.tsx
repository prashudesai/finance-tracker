import { formatMoney, formatDay } from '../../ui/format';
import type { SkipReason } from '../../domain/statement/suggest';
import ui from '../../ui/ui.module.css';
import styles from './ImportStatement.module.css';
import type { Row } from './statementRows';

const SKIP_TEXT: Record<SkipReason, string> = {
  cardBill:
    'Credit card bill: import the card’s statement for the purchases instead, so nothing counts twice',
  cardPayment: 'Payment to the card: the purchases are the spending, so the bill isn’t added',
  refund: "Refund: it lowers spending, so it isn't income",
  ownTransfer: 'Between your own accounts or deposits',
  investment: 'Investment: add it on Wealth as a contribution',
  loan: 'Loan EMI: mark it paid from Debts so the loan stays right',
  cash: 'Cash withdrawal: record what the cash is spent on, or let the month’s review count it',
};

/** One line of the statement: whether it's added, under what, and why it was left out. */
export function StatementRow({
  row,
  card,
  options,
  net,
  refundsFor,
  refundText,
  onInclude,
  onChoose,
}: {
  row: Row;
  card: boolean;
  /** The income sources or expense categories to pick from. */
  options: string[];
  /** What a purchase costs after its refunds. */
  net: number;
  refundsFor: ReadonlyMap<string, unknown>;
  refundText: (key: string) => string;
  onInclude: (include: boolean) => void;
  onChoose: (category: string) => void;
}) {
  const choices = options.includes(row.category) ? options : [...options, row.category];
  return (
    <li className={styles.row} data-included={row.include}>
      <input
        aria-label={`${row.refundOf ? 'Take off refund' : 'Add'} ${row.line.description}, ${formatMoney(row.line.amount)}`}
        checked={row.include}
        // A payment or refund on a card is never income, so it can't be added.
        disabled={card && row.kind === 'income' && !row.refundOf}
        className={styles.tick}
        onChange={(event) => onInclude(event.target.checked)}
        type="checkbox"
      />
      <div className={styles.rowMain}>
        <span className={styles.desc} title={row.line.description}>
          {row.line.description}
        </span>
        <span className={styles.meta}>
          {formatDay(row.line.date)} · line {row.line.line}
          {row.payee ? ` · ${row.payee}` : ''}
        </span>
        {row.recorded ? (
          <span className={styles.reason}>
            Already recorded:{' '}
            {'source' in row.recorded ? row.recorded.source : row.recorded.category} on{' '}
            {formatDay(row.recorded.date)}
          </span>
        ) : row.refundOf ? (
          <span className={styles.reason}>
            {row.include && row.refundOf.startsWith('line:') && !refundsFor.has(row.refundOf)
              ? 'Its purchase isn’t being added, so this does nothing: '
              : 'Refund, comes off '}
            {refundText(row.refundOf)}
          </span>
        ) : row.include && refundsFor.has(`line:${row.line.line}`) ? (
          <span className={styles.reason}>
            {net > 0.5
              ? `${formatMoney(net)} after its refund`
              : 'Fully refunded, so it isn’t added'}
          </span>
        ) : row.skip && !row.include ? (
          <span className={styles.reason}>{SKIP_TEXT[row.skip]}</span>
        ) : null}
        {row.refundOf || (card && row.kind === 'income') ? null : (
          <select
            aria-label={row.kind === 'income' ? 'Income source' : 'Expense category'}
            className={`${ui.fieldSelect} ${styles.category}`}
            onChange={(event) => onChoose(event.target.value)}
            value={row.category}
          >
            {choices.map((choice) => (
              <option key={choice} value={choice}>
                {choice}
              </option>
            ))}
          </select>
        )}
      </div>
      <strong className={row.kind === 'income' ? `${styles.amount} ${ui.gain}` : styles.amount}>
        {row.kind === 'income' ? '+' : '−'}
        {formatMoney(row.line.amount)}
      </strong>
    </li>
  );
}
