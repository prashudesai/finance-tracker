import { bankBalances } from '../../domain/analytics/netWorth';
import type { Reach } from '../../domain/borrowedMoney';
import type { TrackerData } from '../../data/repository';
import { bankCounts } from '../../domain/withdrawnMoney';
import { Choices } from '../../ui/Choices';
import { localDate } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import { BankEffect, InBankChoice } from '../investments/InValue';

export type Where = 'bank' | 'elsewhere';

/**
 * Where borrowed money went, and what that does to the bank. Money paid in is there to spend
 * or invest, so the bank balance goes up by it, unless one typed in since has it already.
 */
export function LoanMoney({
  where,
  onWhere,
  reach,
  onInBank,
  date,
  before,
  after,
}: {
  /** Blank for a loan saved before this was asked. */
  where: Where | '';
  onWhere: (where: Where) => void;
  /** Null until there's an amount and a date, or when the bank isn't changing. */
  reach: Reach | null;
  onInBank: (value: 'yes' | 'no') => void;
  date: string;
  before: TrackerData;
  after: TrackerData;
}) {
  const month = localDate().slice(0, 7);
  const bank = bankBalances(before)(month);
  const counts = bankCounts(before, date.slice(0, 7));
  return (
    <>
      <div className={ui.formWide}>
        <Choices
          label="Where did the money go?"
          onChange={onWhere}
          options={[
            { value: 'bank', label: 'Into our bank' },
            { value: 'elsewhere', label: 'To a seller or builder' },
          ]}
          value={where}
        />
      </div>
      {where === 'bank' && reach ? (
        <>
          {reach.later.length > 0 ? (
            <div className={ui.formWide}>
              <InBankChoice balances={reach.later} onChange={onInBank} value={reach.inBank} />
            </div>
          ) : null}
          {bank !== null && !counts ? (
            <p className={`${ui.caption} ${ui.formWide}`} role="status">
              This is from before your bank balances begin, so they already count it.
            </p>
          ) : bank === null && date < month ? null : (
            <BankEffect after={bankBalances(after)(month)} before={bank} />
          )}
        </>
      ) : null}
    </>
  );
}
