import type { RecordWrite } from '../../data/repository';
import type { Valuation } from '../../schema/holdings';
import { Choices } from '../../ui/Choices';
import { formatDay, formatMoney } from '../../ui/format';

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
