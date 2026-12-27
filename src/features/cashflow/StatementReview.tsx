import { useMemo, useState } from 'react';
import { recordId, type RecordWrite } from '../../data/repository';
import { roundMoney } from '../../domain/calendar';
import { ANNUAL_BY_DEFAULT, optionLists } from '../../domain/options';
import { monthOpenings, type ParsedStatement } from '../../domain/statement';
import { expenseSchema, incomeSchema } from '../../schema/records';
import { useSettings, useTracker } from '../../store/tracker';
import { formatDay, formatMoney, formatMonth, localDate } from '../../ui/format';
import { useDefaultMember } from '../../ui/MemberField';
import ui from '../../ui/ui.module.css';
import styles from './ImportStatement.module.css';
import { StatementChecks } from './StatementChecks';
import { StatementRow } from './StatementRow';
import { type Row, startingRows } from './statementRows';

/** The list shows this many at a time, so a year's statement stays quick. */
const PAGE = 100;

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

  const [rows, setRows] = useState<Row[]>(() => startingRows(parsed, data, options, card));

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

  return (
    <div className={styles.review}>
      <StatementChecks
        card={card}
        name={name}
        onBack={onBack}
        parsed={parsed}
        recorded={counts.recorded}
      />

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

      <div aria-label="Show" className={`${ui.segmented} ${styles.filters}`} role="tablist">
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
          {visible.slice(0, shown).map(({ row, index }) => (
            <StatementRow
              card={card}
              key={row.line.line}
              net={netOf(row)}
              onChoose={(category) => choose(index, category)}
              onInclude={(include) => update(index, { include })}
              options={row.kind === 'income' ? options.incomeSources : options.expenseCategories}
              refundText={refundText}
              refundsFor={refundsFor}
              row={row}
            />
          ))}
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
