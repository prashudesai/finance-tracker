import { FileText } from 'lucide-react';
import { useMemo, useState } from 'react';
import { recordId, type RecordWrite } from '../../data/repository';
import { isAnyHouseExpense } from '../../domain/analytics/houseExpense';
import { roundMoney } from '../../domain/calendar';
import { ANNUAL_BY_DEFAULT, optionLists } from '../../domain/options';
import { monthOpenings, type ParsedStatement, type StatementLine } from '../../domain/statement';
import { alreadyRecorded, matchRefunds, refundsRecorded } from '../../domain/statement/match';
import { learnPayees, payeeOf, type SkipReason, suggest } from '../../domain/statement/suggest';
import { type Expense, expenseSchema, type Income, incomeSchema } from '../../schema/records';
import { useSettings, useTracker } from '../../store/tracker';
import { formatDay, formatMoney, formatMonth, localDate } from '../../ui/format';
import { useDefaultMember } from '../../ui/MemberField';
import ui from '../../ui/ui.module.css';
import styles from './ImportStatement.module.css';

/** The list shows this many at a time, so a year's statement stays quick. */
const PAGE = 100;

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

interface Row {
  line: StatementLine;
  include: boolean;
  kind: 'income' | 'expense';
  category: string;
  payee: string;
  skip?: SkipReason;
  /** The record this line seems to be already. */
  recorded?: Income | Expense;
  /** A refund's purchase: another line here, `line:12`, or a saved expense's id. */
  refundOf?: string;
  /** Chosen by hand, so later choices for the same payee leave it alone. */
  edited: boolean;
}

type Filter = 'add' | 'recorded' | 'skipped' | 'all';

/** Where the statement is from: a bank account, or a credit card. */
export type Source = 'bank' | 'card';

export interface Added {
  income: number;
  expenses: number;
  refunds: number;
  balances: number;
}

export function Review({
  card,
  name,
  parsed,
  onBack,
  onAdded,
}: {
  /** A credit card statement: purchases become spending, and credits can't be added. */
  card: boolean;
  name: string;
  parsed: ParsedStatement;
  onBack: () => void;
  onAdded: (counts: Added) => void;
}) {
  const data = useTracker((state) => state.data);
  const commit = useTracker((state) => state.commit);
  const settings = useSettings();
  const options = optionLists(settings);
  const defaultMember = useDefaultMember();
  const [member, setMember] = useState(defaultMember);
  const [personal, setPersonal] = useState(false);
  const [filter, setFilter] = useState<Filter>('add');
  const [shown, setShown] = useState(PAGE);
  const [note, setNote] = useState('');
  // Add asks once more, with the count and total, before anything is saved.
  const [confirming, setConfirming] = useState(false);

  const today = localDate();
  const saved = useMemo(
    () => new Map(data.expenses.map((row) => [row.id, row] as const)),
    [data.expenses],
  );

  const [rows, setRows] = useState<Row[]>(() => {
    const learned = learnPayees({ income: data.income, expenses: data.expenses });
    const expenses = data.expenses.filter((row) => !isAnyHouseExpense(row));
    const suggestions = parsed.lines.map((line) =>
      suggest(line, {
        incomeSources: options.incomeSources,
        expenseCategories: options.expenseCategories,
        learned,
        card,
      }),
    );
    const refunds = parsed.lines.filter((_, index) => suggestions[index]?.skip === 'refund');
    const taken = refundsRecorded(refunds, expenses);
    const recorded = new Map([
      ...alreadyRecorded(
        parsed.lines.filter((line) => !taken.has(line.line)),
        { income: data.income, expenses },
      ),
      ...taken,
    ]);
    const byId = new Map<string, Income | Expense>(
      [...data.income, ...expenses].map((row) => [row.id, row]),
    );
    // What a refund can come off: this statement's new purchases, and saved spending. Loan
    // payments and scheduled entries keep the amounts their schedules expect.
    const matches = matchRefunds(
      refunds.filter((line) => !recorded.has(line.line)),
      [
        ...parsed.lines
          .filter(
            (line, index) =>
              line.direction === 'out' &&
              !recorded.has(line.line) &&
              suggestions[index]?.action === 'expense',
          )
          .map((line) => ({ ...line, key: `line:${line.line}` })),
        ...expenses
          .filter((row) => row.notes && !row.loanId && !row.recurringRuleId)
          .map((row) => ({
            key: row.id,
            date: row.date,
            amount: row.amount,
            description: row.notes ?? '',
          })),
      ],
    );
    return parsed.lines.map((line, index) => {
      const suggestion = suggestions[index] as ReturnType<typeof suggest>;
      const match = recorded.get(line.line);
      const refundOf = matches.get(line.line);
      return {
        line,
        kind: line.direction === 'in' ? 'income' : 'expense',
        category: suggestion.category,
        include: refundOf !== undefined || (suggestion.action !== 'skip' && !match),
        payee: payeeOf(line.description),
        ...(suggestion.skip ? { skip: suggestion.skip } : {}),
        ...(match ? { recorded: byId.get(match) } : {}),
        ...(refundOf ? { refundOf } : {}),
        edited: false,
      } satisfies Row;
    });
  });

  // Month balances the statement proves. Offered, never ticked: a family may have other accounts.
  const openings = useMemo(
    () =>
      card
        ? []
        : monthOpenings(parsed, today).map((row) => ({
            ...row,
            existing: data.monthlyBalances.find((item) => item.month === row.month)?.startBalance,
          })),
    [card, data.monthlyBalances, parsed, today],
  );
  const newOpenings = openings.filter(
    (row) => row.existing === undefined || Math.abs(row.existing - row.startBalance) > 0.5,
  );
  const [balanceMonths, setBalanceMonths] = useState<string[]>([]);
  const balancesToSave = newOpenings.filter((row) => balanceMonths.includes(row.month));

  const counts = useMemo(
    () => ({
      add: rows.filter((row) => row.include).length,
      recorded: rows.filter((row) => row.recorded).length,
      skipped: rows.filter((row) => !row.include && !row.recorded).length,
      all: rows.length,
    }),
    [rows],
  );
  const chosen = rows.filter((row) => row.include);
  /** Refunds chosen for each purchase. One whose purchase isn't being added has nothing to do. */
  const refundsFor = new Map<string, { date: string; amount: number }[]>();
  let refundCount = 0;
  for (const row of chosen) {
    if (!row.refundOf) continue;
    const key = row.refundOf;
    const purchase = key.startsWith('line:')
      ? chosen.some((item) => item.kind === 'expense' && `line:${item.line.line}` === key)
      : saved.has(key);
    if (!purchase) continue;
    refundCount += 1;
    refundsFor.set(key, [
      ...(refundsFor.get(key) ?? []),
      { date: row.line.date, amount: row.line.amount },
    ]);
  }
  const refunded = (key: string) =>
    (refundsFor.get(key) ?? []).reduce((sum, row) => sum + row.amount, 0);
  /** What a purchase here costs after its refunds. Nothing is saved for one fully refunded. */
  const netOf = (row: Row) =>
    Math.max(0, roundMoney(row.line.amount - refunded(`line:${row.line.line}`)));
  const incomes = chosen.filter((row) => row.kind === 'income' && !row.refundOf);
  const purchases = chosen.filter((row) => row.kind === 'expense' && netOf(row) > 0.5);
  const savedRefunds = [...refundsFor].filter(([key]) => !key.startsWith('line:'));
  const totalIn = incomes.reduce((sum, row) => sum + row.line.amount, 0);
  const totalOut = purchases.reduce((sum, row) => sum + netOf(row), 0);
  const entryCount = incomes.length + purchases.length;
  const hasChanges = entryCount + savedRefunds.length + balancesToSave.length > 0;
  /** The purchase a refund comes off, in words. */
  const refundText = (key: string) => {
    const line = key.startsWith('line:')
      ? rows.find((row) => `line:${row.line.line}` === key)?.line
      : undefined;
    const record = saved.get(key);
    if (line) return `${line.description}, ${formatDay(line.date)}`;
    return record
      ? `${record.notes ?? record.category}, ${formatDay(record.date)}, already recorded`
      : '';
  };
  const visible = rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) =>
      filter === 'add'
        ? row.include
        : filter === 'recorded'
          ? row.recorded
          : filter === 'skipped'
            ? !row.include && !row.recorded
            : true,
    );

  const update = (index: number, change: Partial<Row>) =>
    setRows((list) => list.map((row, at) => (at === index ? { ...row, ...change } : row)));

  // A category chosen for one payee goes to the rest from that payee that weren't set by hand.
  const choose = (index: number, category: string) => {
    const target = rows[index];
    if (!target) return;
    let others = 0;
    setRows((list) =>
      list.map((row, at) => {
        if (at === index) return { ...row, category, edited: true };
        if (target.payee && row.payee === target.payee && row.kind === target.kind && !row.edited) {
          others += 1;
          return { ...row, category };
        }
        return row;
      }),
    );
    setNote(others > 0 ? `${category} set for ${others} more from ${target.payee}.` : '');
  };

  const add = () => {
    const owner = member || defaultMember || 'Household';
    const writes: RecordWrite[] = [];
    let failed = 0;
    for (const row of [...incomes, ...purchases]) {
      const notes = row.line.description.slice(0, 500);
      const id = crypto.randomUUID();
      if (row.kind === 'income') {
        const parsedRow = incomeSchema.safeParse({
          id,
          date: row.line.date,
          member: owner,
          source: row.category,
          amount: row.line.amount,
          notes,
        });
        if (parsedRow.success)
          writes.push({ type: 'set', collection: 'income', id, value: parsedRow.data });
        else failed += 1;
      } else {
        const refunds = refundsFor.get(`line:${row.line.line}`);
        const parsedRow = expenseSchema.safeParse({
          id,
          date: row.line.date,
          category: row.category,
          subcategory: '',
          amount: netOf(row),
          isAnnual: ANNUAL_BY_DEFAULT.includes(row.category),
          notes,
          ...(refunds ? { refunds } : {}),
          ...(personal && owner !== 'Household' ? { member: owner } : {}),
        });
        if (parsedRow.success)
          writes.push({ type: 'set', collection: 'expenses', id, value: parsedRow.data });
        else failed += 1;
      }
    }
    for (const [id, refunds] of savedRefunds) {
      const record = saved.get(id);
      if (!record) continue;
      const amount = roundMoney(record.amount - refunded(id));
      writes.push(
        amount > 0.5
          ? {
              type: 'set',
              collection: 'expenses',
              id,
              value: { ...record, amount, refunds: [...(record.refunds ?? []), ...refunds] },
            }
          : { type: 'delete', collection: 'expenses', id },
      );
    }
    for (const { month, startBalance } of balancesToSave) {
      const value = { month, startBalance };
      writes.push({
        type: 'set',
        collection: 'monthlyBalances',
        id: recordId.monthlyBalance(value),
        value,
      });
    }
    if (failed > 0) {
      setNote(
        `${failed} entr${failed === 1 ? 'y' : 'ies'} couldn’t be saved as they are. Nothing was added.`,
      );
      return;
    }
    commit(writes);
    onAdded({
      income: incomes.length,
      expenses: purchases.length,
      refunds: refundCount,
      balances: balancesToSave.length,
    });
  };

  const balance = parsed.balance;
  return (
    <div className={styles.review}>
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
          {counts.recorded > 0 ? (
            <li data-tone="neutral">
              {counts.recorded} already recorded, left out so they don’t count twice.
            </li>
          ) : null}
        </ul>
      </section>

      {settings.familyMembers.length > 1 ? (
        <div className={styles.owner}>
          <label className={ui.field}>
            <span className={ui.label}>
              {card ? 'Whose card is this?' : 'Whose account is this?'}
            </span>
            <select
              className={ui.fieldSelect}
              onChange={(event) => setMember(event.target.value)}
              value={member}
            >
              <option value="">Household</option>
              {settings.familyMembers.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          {member ? (
            <label className={ui.check}>
              <input
                checked={personal}
                onChange={(event) => setPersonal(event.target.checked)}
                type="checkbox"
              />
              Count the spending as {member}’s, not the household’s
            </label>
          ) : null}
        </div>
      ) : null}

      {newOpenings.length > 0 ? (
        <details className={ui.fold}>
          <summary>
            Fill in bank balances · {newOpenings.length} month{newOpenings.length === 1 ? '' : 's'}
          </summary>
          <p className={ui.caption}>
            From the statement’s running balance. Tick these only if this is the one bank account
            you track here: with several, the month’s balance is all of them added up.
          </p>
          {newOpenings.map((row) => (
            <label className={ui.check} key={row.month}>
              <input
                checked={balanceMonths.includes(row.month)}
                onChange={(event) =>
                  setBalanceMonths((list) =>
                    event.target.checked
                      ? [...list, row.month]
                      : list.filter((month) => month !== row.month),
                  )
                }
                type="checkbox"
              />
              Start of {formatMonth(row.month)}: {formatMoney(row.startBalance)}
              {row.existing === undefined ? '' : ` (now ${formatMoney(row.existing)})`}
            </label>
          ))}
        </details>
      ) : null}

      <div aria-label="Show" className={ui.segmented} role="tablist">
        {(
          [
            ['add', `To add · ${counts.add}`],
            ['skipped', `Left out · ${counts.skipped}`],
            ...(counts.recorded > 0
              ? [['recorded', `Recorded · ${counts.recorded}`] as const]
              : []),
            ['all', `All · ${counts.all}`],
          ] as const
        ).map(([key, label]) => (
          <button
            aria-selected={filter === key}
            className={filter === key ? ui.segmentActive : ui.segment}
            key={key}
            onClick={() => {
              setFilter(key);
              setShown(PAGE);
            }}
            role="tab"
            type="button"
          >
            {label}
          </button>
        ))}
      </div>

      {note ? (
        <p aria-live="polite" className={styles.note}>
          {note}
        </p>
      ) : null}

      {visible.length === 0 ? (
        <p className={ui.empty}>Nothing here.</p>
      ) : (
        <ul className={styles.rows}>
          {visible.slice(0, shown).map(({ row, index }) => {
            const list = row.kind === 'income' ? options.incomeSources : options.expenseCategories;
            const choices = list.includes(row.category) ? list : [...list, row.category];
            return (
              <li className={styles.row} data-included={row.include} key={row.line.line}>
                <input
                  aria-label={`${row.refundOf ? 'Take off refund' : 'Add'} ${row.line.description}, ${formatMoney(row.line.amount)}`}
                  checked={row.include}
                  // A payment or refund on a card is never income, so it can't be added.
                  disabled={card && row.kind === 'income' && !row.refundOf}
                  className={styles.tick}
                  onChange={(event) => update(index, { include: event.target.checked })}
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
                      {row.include &&
                      row.refundOf.startsWith('line:') &&
                      !refundsFor.has(row.refundOf)
                        ? 'Its purchase isn’t being added, so this does nothing: '
                        : 'Refund, comes off '}
                      {refundText(row.refundOf)}
                    </span>
                  ) : row.include && refundsFor.has(`line:${row.line.line}`) ? (
                    <span className={styles.reason}>
                      {netOf(row) > 0.5
                        ? `${formatMoney(netOf(row))} after its refund`
                        : 'Fully refunded, so it isn’t added'}
                    </span>
                  ) : row.skip && !row.include ? (
                    <span className={styles.reason}>{SKIP_TEXT[row.skip]}</span>
                  ) : null}
                  {row.refundOf || (card && row.kind === 'income') ? null : (
                    <select
                      aria-label={row.kind === 'income' ? 'Income source' : 'Expense category'}
                      className={`${ui.fieldSelect} ${styles.category}`}
                      onChange={(event) => choose(index, event.target.value)}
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
                <strong
                  className={row.kind === 'income' ? `${styles.amount} ${ui.gain}` : styles.amount}
                >
                  {row.kind === 'income' ? '+' : '−'}
                  {formatMoney(row.line.amount)}
                </strong>
              </li>
            );
          })}
        </ul>
      )}
      {visible.length > shown ? (
        <button
          className={ui.quiet}
          onClick={() => setShown((count) => count + PAGE)}
          type="button"
        >
          Show {Math.min(PAGE, visible.length - shown)} more of {visible.length - shown}
        </button>
      ) : null}

      {confirming ? (
        <div aria-label="Confirm" className={styles.confirm} role="group">
          <strong>
            {entryCount > 0
              ? `Add ${entryCount} entr${entryCount === 1 ? 'y' : 'ies'}?`
              : 'Save these changes?'}
          </strong>
          <span>
            {[
              ...(purchases.length > 0
                ? [`${purchases.length} to spending, ${formatMoney(totalOut)}`]
                : []),
              ...(incomes.length > 0
                ? [`${incomes.length} to income, ${formatMoney(totalIn)}`]
                : []),
              ...(refundCount > 0
                ? [`${refundCount} refund${refundCount === 1 ? '' : 's'} taken off`]
                : []),
              ...(balancesToSave.length > 0
                ? [
                    `${balancesToSave.length} bank balance${balancesToSave.length === 1 ? '' : 's'} ${balancesToSave.some((row) => row.existing !== undefined) ? 'set or replaced' : 'set'}`,
                  ]
                : []),
            ].join(' · ')}
          </span>
          <div className={ui.formActions}>
            <button className={ui.quiet} onClick={() => setConfirming(false)} type="button">
              Back
            </button>
            <button className={ui.button} onClick={add} type="button">
              {entryCount > 0 ? `Yes, add ${entryCount}` : 'Yes, save'}
            </button>
          </div>
        </div>
      ) : (
        <div className={styles.footer}>
          <span>
            <span>
              <strong>{entryCount}</strong> to add
            </span>
            <span className={styles.footerTotals}>
              {card ? null : (
                <>
                  <span className={ui.gain}>+{formatMoney(totalIn)}</span> ·{' '}
                </>
              )}
              <span>−{formatMoney(totalOut)}</span>
            </span>
          </span>
          <button
            className={ui.button}
            disabled={!hasChanges}
            onClick={() => setConfirming(true)}
            type="button"
          >
            {entryCount > 0 || !hasChanges ? `Add ${entryCount}` : 'Save'}
          </button>
        </div>
      )}
    </div>
  );
}
