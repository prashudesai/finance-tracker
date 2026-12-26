import { Banknote, Layers, Pencil, TrendingUp } from 'lucide-react';
import type { holdingGroups } from '../../domain/analytics/positions';
import type { RetirementPart } from '../../domain/retirement';
import { formatAmount } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import styles from './Goals.module.css';
import { MoneyField, NumberField } from './RetirementFields';
import { afterOf, BEHAVIOURS, EVERY, monthlyOf, MOVED, type AfterDraft } from './retirementInputs';

const BEHAVIOUR_HINTS = {
  growth: 'Keeps growing after you retire, and is sold bit by bit when spending needs it.',
  income: 'Pays you regularly, like an FD or SCSS, and its value stays the same.',
  both: 'Keeps growing and pays you as well, like a dividend fund or a rented flat.',
} as const;

/** What each investment does after retiring, with the one being edited open. */
export function AfterRetiring({
  groups,
  atRetirement: parts,
  draftFor,
  editing,
  onEdit,
  onChange,
}: {
  groups: (ReturnType<typeof holdingGroups>[number] & { value: number })[];
  /** What each is worth on the day of retiring, once the plan can be worked out. */
  atRetirement: RetirementPart[];
  draftFor: (key: string) => AfterDraft;
  editing: string | null;
  onEdit: (key: string | null) => void;
  onChange: (key: string, change: Partial<AfterDraft>) => void;
}) {
  return (
    <ul aria-label="Each investment after retiring" className={styles.afterList}>
      {groups.map((group) => {
        const draft = draftFor(group.key);
        const after = afterOf(draft);
        const atRetirement = parts.find((part) => part.name === group.key);
        const moved = parts.find((part) => part.name === `${group.key}${MOVED}`);
        const monthly = (part: RetirementPart | undefined, payout: number) =>
          formatAmount(Math.round(((part?.value ?? 0) * payout) / 1200));
        const pays =
          draft.payoutIn === 'amount'
            ? Number(draft.payoutAmount) > 0
              ? `pays ${formatAmount(Number(draft.payoutAmount))} a ${draft.payoutEvery}`
              : 'pays an amount not set yet'
            : `pays ${draft.payout || 0}% of its value a year`;
        const does =
          draft.behaviour === 'growth'
            ? `Grows ${draft.growth || 0}% a year`
            : draft.behaviour === 'income'
              ? `Income: ${pays}`
              : `Grows ${draft.growth || 0}% and ${pays}`;
        const extra = [
          draft.behaviour !== 'income' && draft.moving
            ? `moves ${draft.moveShare || 0}% into income`
            : '',
          draft.behaviour !== 'growth' && draft.sellable ? 'can be sold' : '',
        ].filter(Boolean);
        const open = editing === group.key;
        const Icon =
          draft.behaviour === 'growth'
            ? TrendingUp
            : draft.behaviour === 'income'
              ? Banknote
              : Layers;
        return (
          <li className={styles.afterRow} data-open={open || undefined} key={group.key}>
            <button
              aria-expanded={open}
              aria-label={`${group.label}: ${does}. ${open ? 'Close' : 'Edit'}`}
              className={styles.afterTile}
              onClick={() => onEdit(open ? null : group.key)}
              type="button"
            >
              <span aria-hidden="true" className={styles.afterIcon} data-kind={draft.behaviour}>
                <Icon size={18} />
              </span>
              <span className={styles.afterText}>
                <strong>{group.label}</strong>
                <small>
                  {formatAmount(Math.round(group.value))} today
                  {group.holdings.length > 1 ? ` · ${group.holdings.length} accounts` : ''}
                </small>
                <span className={styles.afterDoes}>
                  {does}
                  {extra.length > 0 ? ` · ${extra.join(' · ')}` : ''}
                </span>
              </span>
              <span className={styles.afterEdit}>
                {open ? 'Done' : <Pencil aria-hidden="true" size={15} />}
              </span>
            </button>
            {open ? (
              <div className={styles.afterEditor}>
                <div
                  aria-label={`${group.label} after retiring`}
                  className={styles.behaviours}
                  role="radiogroup"
                >
                  {BEHAVIOURS.map(([key, label]) => (
                    <button
                      aria-checked={draft.behaviour === key}
                      className={styles.behaviour}
                      key={key}
                      onClick={() => onChange(group.key, { behaviour: key })}
                      role="radio"
                      type="button"
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <p className={styles.afterHint}>{BEHAVIOUR_HINTS[draft.behaviour]}</p>
                {draft.behaviour !== 'income' ? (
                  <div className={styles.afterFields}>
                    <NumberField
                      label="Grows a year (%)"
                      onChange={(value) => onChange(group.key, { growth: value })}
                      step={0.5}
                      value={draft.growth}
                    />
                  </div>
                ) : null}
                {draft.behaviour !== 'growth' ? (
                  <div className={styles.afterStep}>
                    <span className={styles.afterStepLabel}>How does it pay you?</span>
                    <div
                      aria-label={`How ${group.label} pays`}
                      className={styles.payIn}
                      role="radiogroup"
                    >
                      {(
                        [
                          ['amount', '₹ amount'],
                          ['percent', '% a year'],
                        ] as const
                      ).map(([key, label]) => (
                        <button
                          aria-checked={draft.payoutIn === key}
                          className={styles.behaviour}
                          key={key}
                          onClick={() => onChange(group.key, { payoutIn: key })}
                          role="radio"
                          type="button"
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    {draft.payoutIn === 'amount' ? (
                      <div
                        aria-label={`How often ${group.label} pays`}
                        className={styles.every}
                        role="radiogroup"
                      >
                        {EVERY.map(([key, label]) => (
                          <button
                            aria-checked={draft.payoutEvery === key}
                            className={styles.behaviour}
                            key={key}
                            onClick={() => onChange(group.key, { payoutEvery: key })}
                            role="radio"
                            type="button"
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <div className={styles.afterFields}>
                      {draft.payoutIn === 'amount' ? (
                        <MoneyField
                          label={`Amount each ${draft.payoutEvery} (₹)`}
                          onChange={(value) => onChange(group.key, { payoutAmount: value })}
                          value={draft.payoutAmount}
                        />
                      ) : (
                        <NumberField
                          label="Share of its value paid a year (%)"
                          onChange={(value) => onChange(group.key, { payout: value })}
                          step={0.1}
                          value={draft.payout}
                        />
                      )}
                    </div>
                  </div>
                ) : null}
                {draft.behaviour !== 'growth' && atRetirement ? (
                  <span className={ui.caption}>
                    {after.payoutFixed
                      ? `${formatAmount(after.payoutFixed.amount)} a ${after.payoutFixed.every} from when you retire${after.payoutFixed.every === 'month' ? '' : `, about ${formatAmount(Math.round(monthlyOf(after.payoutFixed)))} a month`}${atRetirement.value > 0 ? `, or ${((monthlyOf(after.payoutFixed) * 1200) / atRetirement.value).toFixed(1)}% a year of ${formatAmount(atRetirement.value)}` : ''}`
                      : `About ${monthly(atRetirement, after.payout)} a month when you retire, on ${formatAmount(atRetirement.value)}`}
                    {draft.behaviour === 'income' ? ', which stays the same' : ''}.
                  </span>
                ) : null}
                {draft.behaviour !== 'growth' ? (
                  <label className={ui.check}>
                    <input
                      checked={draft.sellable}
                      onChange={(event) => onChange(group.key, { sellable: event.target.checked })}
                      type="checkbox"
                    />
                    If other money runs out, this can be sold too
                  </label>
                ) : null}
                {draft.behaviour !== 'income' ? (
                  <label className={ui.check}>
                    <input
                      checked={draft.moving}
                      onChange={(event) => onChange(group.key, { moving: event.target.checked })}
                      type="checkbox"
                    />
                    At retirement, move part of it into something that pays income
                  </label>
                ) : null}
                {draft.behaviour !== 'income' && draft.moving ? (
                  <>
                    <div className={styles.afterFields}>
                      <NumberField
                        label="Share to move (%)"
                        onChange={(value) => onChange(group.key, { moveShare: value })}
                        step={5}
                        value={draft.moveShare}
                      />
                      <NumberField
                        label="It pays a year (%)"
                        onChange={(value) => onChange(group.key, { movePayout: value })}
                        step={0.1}
                        value={draft.movePayout}
                      />
                    </div>
                    {moved && after.move ? (
                      <span className={ui.caption}>
                        {formatAmount(moved.value)} moved, such as into SCSS or an annuity, paying
                        about {monthly(moved, after.move.payout)} a month.
                      </span>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
