import { type CSSProperties, useState } from 'react';
import type { ProjectionAsset } from '../../domain/projection';
import type { Scenario } from '../../schema/settings';
import { useSaveSettings, useSettings, useTracker } from '../../store/tracker';
import { formatMoney } from '../../ui/format';
import { Modal } from '../../ui/Modal';
import ui from '../../ui/ui.module.css';
import { useIsPhone } from '../../ui/useIsPhone';
import styles from './Projection.module.css';

const MAX_YEARS = 10;

/** Longer than the slider, for anyone planning further ahead. */
const MAX_TYPED_YEARS = 40;

export const toneOf = (scenario: Scenario) =>
  ({ '--tone': `var(--scenario-${scenario})` }) as CSSProperties;

function contributionGroup({ kind }: ProjectionAsset) {
  if (kind === 'pf' || kind === 'eps') return 'PF + EPS';
  if (kind === 'ppf') return 'PPF';
  if (kind === 'nps') return 'NPS';
  return 'Investments';
}

export function Settings({
  assets,
  starting,
  gratuityNow,
  contributions,
}: {
  assets: ProjectionAsset[];
  starting: ProjectionAsset[];
  gratuityNow: number;
  contributions: number | undefined;
}) {
  const settings = useSettings();
  const save = useSaveSettings();
  const hasGratuity = useTracker((state) => state.data.gratuityAccounts.length > 0);
  const phone = useIsPhone();
  const [years, setYears] = useState(settings.projectionYears);
  const [typed, setTyped] = useState(String(settings.projectionYears));
  const [managing, setManaging] = useState(false);
  const paying = assets.filter((asset) => asset.monthly > 0);
  const included = paying.filter((asset) => !settings.excludedContributions.includes(asset.name));
  const monthly = settings.includeMonthlyContributions
    ? included.reduce((sum, asset) => sum + asset.monthly, 0)
    : 0;
  // The pension part of a PF contribution grows here, though Wealth leaves it out.
  const pension = included.find((asset) => asset.kind === 'eps')?.monthly ?? 0;
  const groups = new Map<string, number>();
  for (const asset of included) {
    const group = contributionGroup(asset);
    groups.set(group, (groups.get(group) ?? 0) + asset.monthly);
  }
  const gratuityIncluded = hasGratuity && settings.includeGratuity;
  const saveYears = (value: number) => {
    const next = Math.min(MAX_TYPED_YEARS, Math.max(1, Math.round(value) || 1));
    setYears(next);
    setTyped(String(next));
    if (next !== settings.projectionYears) save({ projectionYears: next });
  };
  const commitYears = () => saveYears(years);
  // Follows the saved value, so the slider doesn't shift while it's being dragged.
  const sliderEnd = Math.max(MAX_YEARS, settings.projectionYears);

  return (
    <section className={`${ui.card} ${styles.settings}`}>
      <h2 style={{ fontSize: '1.2rem' }}>Projection settings</h2>
      <div className={styles.overline}>Investment horizon</div>
      <div className={styles.horizon}>
        <input
          aria-label="Projection years"
          max={sliderEnd}
          min="1"
          onChange={(event) => {
            setYears(Number(event.target.value));
            setTyped(event.target.value);
          }}
          onKeyUp={commitYears}
          onMouseUp={commitYears}
          onTouchEnd={commitYears}
          type="range"
          value={years}
        />
        <label className={styles.years}>
          <input
            aria-label="Number of years"
            inputMode="numeric"
            max={MAX_TYPED_YEARS}
            min="1"
            onBlur={() => saveYears(Number(typed))}
            onChange={(event) => setTyped(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') event.currentTarget.blur();
            }}
            type="number"
            value={typed}
          />
          {Number(typed) === 1 ? 'year' : 'years'}
        </label>
      </div>
      <div className={styles.range}>
        <span>1 year</span>
        <span>{sliderEnd} years</span>
      </div>
      <div className={styles.toggleBox}>
        <label className={ui.toggleRow}>
          <span className={styles.overline}>Include monthly contributions</span>
          <input
            checked={settings.includeMonthlyContributions}
            className={ui.switch}
            onChange={(event) => save({ includeMonthlyContributions: event.target.checked })}
            role="switch"
            type="checkbox"
          />
        </label>
        {settings.includeMonthlyContributions && paying.length > 0 ? (
          <div className={styles.contribution}>
            <span>
              {formatMoney(monthly)}/month · {included.length} of {paying.length} included
              {pension > 0 ? (
                <small className={styles.pension}>
                  With {formatMoney(pension)} to your PF pension
                </small>
              ) : null}
            </span>
            <button className={ui.quiet} onClick={() => setManaging(true)} type="button">
              Manage ›
            </button>
          </div>
        ) : null}
      </div>
      {hasGratuity ? (
        <div className={styles.toggleBox}>
          <label className={ui.toggleRow}>
            <span className={styles.overline}>Gratuity balance</span>
            <input
              checked={settings.includeGratuity}
              className={ui.switch}
              onChange={(event) => save({ includeGratuity: event.target.checked })}
              role="switch"
              type="checkbox"
            />
          </label>
        </div>
      ) : null}
      <div className={styles.inputs} hidden={phone}>
        <div className={styles.overline}>Your projection inputs</div>
        <div>
          <div className={styles.inputRow}>
            <span>Starting portfolio</span>
            <strong>{formatMoney(starting.reduce((sum, row) => sum + row.current, 0))}</strong>
          </div>
          {gratuityIncluded ? (
            <div className={ui.caption}>Includes gratuity shown below.</div>
          ) : null}
        </div>
        <div>
          <div className={styles.inputRow}>
            <span>Monthly contributions</span>
            <strong>{formatMoney(monthly)}</strong>
          </div>
          {monthly > 0 ? (
            <div className={ui.caption}>
              {[...groups].map(([name, amount]) => `${name} ${formatMoney(amount)}`).join(' · ')}
            </div>
          ) : null}
        </div>
        {contributions === undefined ? null : (
          <div>
            <div className={styles.inputRow}>
              <span>
                Contributions over {settings.projectionYears}{' '}
                {settings.projectionYears === 1 ? 'year' : 'years'}
              </span>
              <strong>{formatMoney(contributions)}</strong>
            </div>
            <div className={ui.caption}>Uses your selected contributions and annual increases.</div>
          </div>
        )}
        {gratuityIncluded ? (
          <div className={styles.inputRow}>
            <span>Gratuity included</span>
            <strong>{formatMoney(gratuityNow)}</strong>
          </div>
        ) : null}
      </div>
      {phone ? null : (
        <p className={ui.caption}>Changing these settings affects projections only.</p>
      )}
      {managing ? (
        <Modal onClose={() => setManaging(false)} title="Monthly contributions">
          <div className={ui.page}>
            {paying.map((asset) => (
              <label className={ui.check} key={asset.name}>
                <input
                  checked={!settings.excludedContributions.includes(asset.name)}
                  onChange={() =>
                    save({
                      excludedContributions: settings.excludedContributions.includes(asset.name)
                        ? settings.excludedContributions.filter((name) => name !== asset.name)
                        : [...settings.excludedContributions, asset.name],
                    })
                  }
                  type="checkbox"
                />
                {asset.name} · {formatMoney(asset.monthly)}
              </label>
            ))}
          </div>
        </Modal>
      ) : null}
    </section>
  );
}
