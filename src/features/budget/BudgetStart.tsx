import { Copy, Sparkles } from 'lucide-react';
import { budgetTotal } from '../../domain/budget';
import { financialYearLabel } from '../../domain/calendar';
import type { Budget } from '../../schema/records';
import { Field } from '../../ui/Field';
import { formatMoney } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import styles from './Budget.module.css';

/** How much a plan's amounts go up when it's carried into the next year, as typed. */
export interface Rises {
  prices: string;
  kids: string;
}

function RiseFields({ rises, onChange }: { rises: Rises; onChange: (rises: Rises) => void }) {
  return (
    <div className={styles.rises}>
      <Field label="Prices up by (%)">
        <input
          inputMode="decimal"
          min="0"
          onChange={(event) => onChange({ ...rises, prices: event.target.value })}
          type="number"
          value={rises.prices}
        />
      </Field>
      <Field label="School fees up by (%)">
        <input
          inputMode="decimal"
          min="0"
          onChange={(event) => onChange({ ...rises, kids: event.target.value })}
          type="number"
          value={rises.kids}
        />
      </Field>
    </div>
  );
}

/** Shown until a year has a plan: where the suggested amounts come from, and a way to keep them. */
export function StartingPlan({
  previous,
  fromPrevious,
  blank,
  rises,
  onFromPrevious,
  onRises,
  onSave,
}: {
  /** The year before, when it was planned. */
  previous: number | null;
  /** Whether the suggestion is that plan, rather than recent spending. */
  fromPrevious: boolean;
  blank: boolean;
  rises: Rises;
  onFromPrevious: (value: boolean) => void;
  onRises: (rises: Rises) => void;
  onSave: () => void;
}) {
  return (
    <section className={ui.card}>
      <div className={ui.cardHeader}>
        <h2 className={ui.cardTitle}>
          <Sparkles aria-hidden="true" size={18} /> A plan to start from
        </h2>
      </div>
      {previous === null ? null : (
        <div aria-label="Start from" className={ui.segmented} role="radiogroup">
          {(
            [
              [true, 'Last year’s plan'],
              [false, 'Recent spending'],
            ] as const
          ).map(([value, label]) => (
            <button
              aria-checked={fromPrevious === value}
              className={fromPrevious === value ? ui.segmentActive : ui.segment}
              key={label}
              onClick={() => onFromPrevious(value)}
              role="radio"
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <p className={ui.caption}>
        {previous !== null && fromPrevious
          ? `Your ${financialYearLabel(previous)} plan, with prices up a little. Change anything below, or keep it as it is.`
          : blank
            ? 'Tap a line below to add what you expect to pay, starting with rent and groceries. The plan saves as you go.'
            : 'Amounts come from your policies, regular payments and the last twelve months of spending. Change anything below, or keep it as it is.'}
      </p>
      {previous !== null && fromPrevious ? <RiseFields onChange={onRises} rises={rises} /> : null}
      {blank ? null : (
        <div className={ui.actions}>
          <button className={ui.button} onClick={onSave} type="button">
            Save this plan
          </button>
        </div>
      )}
    </section>
  );
}

/** Under a saved plan: the year after it, already planned or made from this one. */
export function NextYearPlan({
  year,
  next,
  rises,
  onRises,
  onOpen,
  onCreate,
}: {
  year: number;
  next: Budget | undefined;
  rises: Rises;
  onRises: (rises: Rises) => void;
  onOpen: () => void;
  onCreate: () => void;
}) {
  return (
    <section aria-labelledby="budget-next" className={ui.card}>
      <h2 className={ui.cardTitle} id="budget-next">
        <Copy aria-hidden="true" size={18} /> Plan {financialYearLabel(year)}
      </h2>
      {next ? (
        <>
          <p className={ui.caption}>
            {financialYearLabel(year)} already has a plan of {formatMoney(budgetTotal(next))}.
          </p>
          <div className={ui.actions}>
            <button className={ui.quiet} onClick={onOpen} type="button">
              Open it
            </button>
          </div>
        </>
      ) : (
        <>
          <p className={ui.caption}>Start next year from this plan, with prices up a little.</p>
          <RiseFields onChange={onRises} rises={rises} />
          <div className={ui.actions}>
            <button className={ui.button} onClick={onCreate} type="button">
              Create {financialYearLabel(year)} plan
            </button>
          </div>
        </>
      )}
    </section>
  );
}
