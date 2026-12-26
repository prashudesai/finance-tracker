import { TrendingUp } from 'lucide-react';
import { Link } from 'react-router';
import type { ProjectionAsset, ProjectionResult } from '../../domain/projection';
import type { Scenario } from '../../schema/settings';
import { useSettings } from '../../store/tracker';
import { EmptyState } from '../../ui/EmptyState';
import ui from '../../ui/ui.module.css';
import styles from './Projection.module.css';
import { Assumptions, Growth } from './ProjectionAssets';
import { Breakdown } from './ProjectionBreakdown';
import { Settings } from './ProjectionSettings';

export function ProjectionView({
  assets,
  starting,
  gratuityNow,
  results,
  error,
  scenario,
  onScenario,
}: {
  assets: ProjectionAsset[];
  starting: ProjectionAsset[];
  gratuityNow: number;
  results: Record<Scenario, ProjectionResult> | null;
  error: string;
  scenario: Scenario;
  onScenario: (scenario: Scenario) => void;
}) {
  const { projectionYears } = useSettings();
  if (assets.length === 0 && starting.length === 0) {
    return (
      <section className={ui.card}>
        <EmptyState
          action={
            <Link className={ui.button} state={{ add: 'investment' }} to="/investments">
              Add your first investment
            </Link>
          }
          icon={TrendingUp}
          text="Add what you own, and see what it could grow to in tough, expected and good years."
          title="Nothing to project yet"
        />
      </section>
    );
  }
  return (
    <div className={ui.page}>
      {error ? (
        <p className={ui.notice} role="alert">
          {error}
        </p>
      ) : null}
      <div className={styles.layout}>
        <Settings
          assets={assets}
          contributions={results?.[scenario].totalContributions}
          gratuityNow={gratuityNow}
          starting={starting}
        />
        {results ? (
          <Growth
            onScenario={onScenario}
            results={results}
            scenario={scenario}
            years={projectionYears}
          />
        ) : null}
      </div>
      <Assumptions assets={assets} />
      {results ? <Breakdown rows={results[scenario].rows} scenario={scenario} /> : null}
      <Link className={`${ui.card} ${ui.linkRow}`} to="/analytics/goals">
        <span>
          <strong>Goal planning</strong>
          <span className={ui.caption} style={{ display: 'block' }}>
            Your goals have their own page, including a portfolio target
          </span>
        </span>
        <span aria-hidden="true">›</span>
      </Link>
    </div>
  );
}
