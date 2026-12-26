import { ChevronDown, Plus } from 'lucide-react';
import { useState } from 'react';
import { financialYearLabel } from '../../domain/calendar';
import type { GrowthType } from '../../domain/holdings';
import type { ProjectionAsset, ProjectionResult, ProjectionYear } from '../../domain/projection';
import { type Scenario, SCENARIOS } from '../../schema/settings';
import { useTracker } from '../../store/tracker';
import { LineChart } from '../../ui/charts';
import { formatLakhs, formatMoney } from '../../ui/format';
import { Modal } from '../../ui/Modal';
import { Metric } from '../../ui/Stat';
import ui from '../../ui/ui.module.css';
import { useIsPhone } from '../../ui/useIsPhone';
import styles from './Projection.module.css';
import {
  AdjustmentForm,
  PlannedChanges,
  RateInput,
  SCENARIO_LABELS,
  useAssumptions,
} from './ProjectionParts';
import { toneOf } from './ProjectionSettings';

export function Growth({
  results,
  scenario,
  onScenario,
  years,
}: {
  results: Record<Scenario, ProjectionResult>;
  scenario: Scenario;
  onScenario: (scenario: Scenario) => void;
  years: number;
}) {
  const chosen = results[scenario];
  const phone = useIsPhone();
  const label = (row: ProjectionYear) => financialYearLabel(row.fyStart);
  const span = `${years}-year`;
  return (
    <section className={ui.card}>
      <h2 style={{ fontSize: '1.2rem' }}>Projected portfolio growth</h2>
      <LineChart
        height={phone ? undefined : 400}
        narrow={phone}
        series={SCENARIOS.map((item) => ({
          name: SCENARIO_LABELS[item],
          color: `var(--scenario-${item})`,
          points: [
            { label: 'Today', value: results[item].rows[0]?.opening ?? 0 },
            ...results[item].rows.map((row) => ({ label: label(row), value: row.closing })),
          ],
        }))}
        title="Projected closing value by financial year"
      />
      <h3 style={{ margin: 0, fontSize: '1rem' }}>{span} scenario comparison</h3>
      <div className={styles.scenarios}>
        {SCENARIOS.map((item) => (
          <button
            aria-pressed={item === scenario}
            className={styles.scenario}
            key={item}
            onClick={() => onScenario(item)}
            style={toneOf(item)}
            type="button"
          >
            <span className={styles.overline}>{SCENARIO_LABELS[item]}</span>
            <span className={styles.scenarioValue}>{formatLakhs(results[item].ending, 1)}</span>
          </button>
        ))}
      </div>
      <p className={ui.caption}>Choose a scenario for exact values and its yearly breakdown.</p>
      <div className={styles.detail}>
        <div className={styles.detailTitle} style={toneOf(scenario)}>
          <i aria-hidden="true" />
          {SCENARIO_LABELS[scenario]} · {span} projection
        </div>
        <div className={`${ui.compact} ${phone ? '' : styles.fourAcross}`}>
          <Metric label="Projected value" value={formatMoney(chosen.ending)} />
          <Metric label="Total contributions" value={formatMoney(chosen.totalContributions)} />
          <Metric label="Projected growth" value={formatMoney(chosen.totalGrowth)} />
          <Metric label="Planned additions" value={formatMoney(chosen.totalAdditions)} />
        </div>
      </div>
    </section>
  );
}

function AssetCard({ asset, peak }: { asset: ProjectionAsset; peak: number }) {
  const { setRate, setStepUp } = useAssumptions();
  const market = asset.assumptionGroup === 'market';
  const fixed = asset.assumptionGroup === 'fixed';
  return (
    <details className={styles.asset}>
      <summary>
        <div className={styles.assetTop}>
          <span>{asset.name}</span>
          <span className={styles.assetValue}>
            {formatMoney(asset.current)}
            <ChevronDown aria-hidden="true" className={styles.chevron} size={14} />
          </span>
        </div>
        {asset.monthly > 0 ? (
          <div className={styles.assetMeta}>
            <span>Monthly {formatMoney(asset.monthly)}</span>
            <span>Step-up {asset.stepUpPercent}%</span>
          </div>
        ) : null}
        {market ? (
          <div className={styles.rates}>
            {SCENARIOS.map((item) => (
              <div className={styles.rate} key={item} style={toneOf(item)}>
                <div>
                  <span>{SCENARIO_LABELS[item]}</span>
                  <span>{asset.returns[item]}%</span>
                </div>
                <div className={styles.rateTrack}>
                  <span style={{ width: `${(asset.returns[item] / peak) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        ) : null}
        {fixed ? (
          <div className={styles.fixedRate}>
            <span>Fixed interest</span>
            <span>{asset.returns.base}%</span>
          </div>
        ) : null}
        {market || fixed ? null : <div className={ui.caption}>No growth assumed</div>}
      </summary>
      {market || fixed ? (
        <div className={styles.edit}>
          {(market ? SCENARIOS : (['base'] as const)).map((item) => (
            <label key={item}>
              {market ? SCENARIO_LABELS[item] : 'Fixed interest'} %
              <RateInput
                label={`${asset.name} ${item} return`}
                onChange={(value) => setRate(asset, item, value)}
                value={asset.returns[item]}
              />
            </label>
          ))}
          <label>
            Step-up %
            <RateInput
              label={`${asset.name} annual step-up`}
              onChange={(value) => setStepUp(asset, value)}
              value={asset.stepUpPercent}
            />
          </label>
        </div>
      ) : null}
    </details>
  );
}

const GROUPS = [
  { key: 'market', title: 'Market linked', text: 'Stress · Base · Optimistic' },
  { key: 'fixed', title: 'Fixed returns', text: 'One fixed interest rate or ROI' },
  { key: 'no-return', title: 'No return', text: 'Balance carried forward with no growth' },
] as const;

export function Assumptions({ assets }: { assets: ProjectionAsset[] }) {
  const adjustments = useTracker((state) => state.data.projectionAdjustments);
  const phone = useIsPhone();
  const [adding, setAdding] = useState(false);
  const [openGroup, setOpenGroup] = useState<GrowthType | null>(null);
  const peak = Math.max(1, ...assets.flatMap((asset) => SCENARIOS.map((s) => asset.returns[s])));
  const planned = (type: 'add' | 'withdraw') =>
    adjustments.filter((row) => row.type === type).reduce((sum, row) => sum + row.amount, 0);
  return (
    <section className={ui.card}>
      <div>
        <h2 style={{ fontSize: '1.2rem' }}>Current values and assumptions</h2>
        <div className={ui.caption}>Choose a group to view or edit assumptions.</div>
      </div>
      {assets.length === 0 ? (
        <p className={ui.empty}>Add investments to project their growth.</p>
      ) : phone ? (
        <>
          <div className={styles.groupTiles}>
            {GROUPS.map(({ key, title }) => {
              const count = assets.filter((asset) => asset.assumptionGroup === key).length;
              return (
                <button
                  aria-pressed={openGroup === key}
                  className={styles.groupTile}
                  key={key}
                  onClick={() => setOpenGroup(openGroup === key ? null : key)}
                  type="button"
                >
                  <strong>{title}</strong>
                  <span className={ui.caption}>
                    {count} {count === 1 ? 'type' : 'types'}
                  </span>
                </button>
              );
            })}
          </div>
          {openGroup ? (
            assets
              .filter((asset) => asset.assumptionGroup === openGroup)
              .map((asset) => <AssetCard asset={asset} key={asset.name} peak={peak} />)
          ) : (
            <p className={ui.caption}>Tap a group to show its investments.</p>
          )}
        </>
      ) : (
        <div className={styles.groups}>
          {GROUPS.map(({ key, title, text }) => {
            const rows = assets.filter((asset) => asset.assumptionGroup === key);
            return (
              <div className={styles.group} key={key}>
                <div className={styles.groupHeader}>
                  <div>
                    <strong>{title}</strong>
                    <div className={ui.caption}>{text}</div>
                  </div>
                  <span className={styles.count}>
                    {rows.length} {rows.length === 1 ? 'TYPE' : 'TYPES'}
                  </span>
                </div>
                {rows.map((asset) => (
                  <AssetCard asset={asset} key={asset.name} peak={peak} />
                ))}
              </div>
            );
          })}
        </div>
      )}
      <details className={styles.planned}>
        <summary>
          <div>
            <strong>Planned one-time changes</strong>
            <div className={ui.caption}>{adjustments.length} planned</div>
          </div>
          <span className={styles.chips}>
            <span className={styles.added}>Additions {formatMoney(planned('add'))}</span>
            <span className={styles.withdrawn}>Withdrawals {formatMoney(planned('withdraw'))}</span>
            <ChevronDown aria-hidden="true" size={14} />
          </span>
        </summary>
        <div className={styles.plannedBody}>
          <PlannedChanges />
          <div>
            <button className={ui.quiet} onClick={() => setAdding(true)} type="button">
              <Plus size={16} /> Add
            </button>
          </div>
        </div>
      </details>
      {adding ? (
        <Modal onClose={() => setAdding(false)} title="Add planned change">
          <AdjustmentForm
            categories={assets.map((asset) => asset.name)}
            onDone={() => setAdding(false)}
          />
        </Modal>
      ) : null}
    </section>
  );
}
