import { recordId, type RecordWrite } from '../../data/repository';
import { previousMonth } from '../../domain/calendar';
import type { Valuation } from '../../schema/holdings';
import type { MonthlyBalance } from '../../schema/records';
import { Choices } from '../../ui/Choices';
import { formatDay, formatMoney, formatMonth } from '../../ui/format';
import ui from '../../ui/ui.module.css';

/** Saves checks moved by `shiftChecks`. */
export const checkWrites = (rows: readonly Valuation[]): RecordWrite[] =>
  rows.map((row) => ({ type: 'set', collection: 'valuations', id: row.id, value: row }));

/**
 * For an entry dated on or before a value check: whether that check already includes it. If
 * not, the value moves with the entry. Shows nothing when no check is on or after its date.
 */
export function InValueChoice({
  checks,
  included,
  onChange,
  no,
}: {
  checks: readonly Valuation[];
  included: boolean;
  onChange: (included: boolean) => void;
  /** The answer that moves the value, such as "No, add it to the value". */
  no: string;
}) {
  const latest = checks.reduce<Valuation | null>(
    (last, row) => (last && last.date > row.date ? last : row),
    null,
  );
  if (!latest) return null;
  const others = checks.length - 1;
  return (
    <Choices
      label={`Is it already in the value of ${formatMoney(latest.value)} checked on ${formatDay(latest.date)}${
        others > 0 ? ` (and ${others} earlier ${others === 1 ? 'check' : 'checks'})` : ''
      }?`}
      onChange={(answer) => onChange(answer === 'yes')}
      options={[
        { value: 'no', label: no },
        { value: 'yes', label: 'Yes, it’s already in it' },
      ]}
      value={included ? 'yes' : 'no'}
    />
  );
}

/** Saves bank balances moved by `shiftBalances`. */
export const balanceWrites = (rows: readonly MonthlyBalance[]): RecordWrite[] =>
  rows.map((row) => ({
    type: 'set',
    collection: 'monthlyBalances',
    id: recordId.monthlyBalance(row),
    value: row,
  }));

/**
 * For money taken out before a bank balance that's already typed in: whether that balance
 * includes it. The form works out the likely answer, and it can be changed here.
 */
export function InBankChoice({
  balances,
  value,
  onChange,
}: {
  /** From `balancesAfter`, oldest first. */
  balances: readonly MonthlyBalance[];
  value: 'yes' | 'no';
  onChange: (value: 'yes' | 'no') => void;
}) {
  const latest = balances.at(-1);
  if (!latest) return null;
  const others = balances.length - 1;
  return (
    <Choices
      label={`Is it already in the ${formatMoney(latest.startBalance)} you had in the bank at the end of ${formatMonth(previousMonth(latest.month))}${
        others > 0 ? ` (and ${others} earlier ${others === 1 ? 'balance' : 'balances'})` : ''
      }?`}
      onChange={onChange}
      options={[
        { value: 'no', label: 'No, add it to the bank' },
        { value: 'yes', label: 'Yes, it’s already in it' },
      ]}
      value={value}
    />
  );
}

/** The bank before and after money comes in, ready to spend or invest. */
export function BankEffect({ before, after }: { before: number | null; after: number | null }) {
  return (
    <p className={`${ui.caption} ${ui.formWide}`} role="status">
      {before === null || after === null ? (
        'Enter your bank balance on Money, and this is added to it.'
      ) : after > before ? (
        <span>
          In the bank: {formatMoney(before)} → <strong>{formatMoney(after)}</strong>, ready to spend
          or invest.
        </span>
      ) : (
        `Your bank balance stays at ${formatMoney(before)}.`
      )}
    </p>
  );
}
