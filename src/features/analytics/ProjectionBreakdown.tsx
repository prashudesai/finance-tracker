import { financialYearLabel } from '../../domain/calendar';
import type { ProjectionYear } from '../../domain/projection';
import type { Scenario } from '../../schema/settings';
import { formatLakhs, formatPercent } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import { useIsPhone } from '../../ui/useIsPhone';
import { SortHeader, type SortValue, useSort } from '../../ui/useSort';
import { SCENARIO_LABELS } from './ProjectionParts';

type BreakdownColumn = 'fy' | 'opening' | 'changes' | 'growth' | 'closing' | 'share';

const changesIn = (row: ProjectionYear) => row.contributions + row.additions - row.withdrawals;

const growthShare = (row: ProjectionYear) => (row.opening > 0 ? row.growth / row.opening : 0);

function breakdownValue(row: ProjectionYear, column: BreakdownColumn): SortValue {
  if (column === 'fy') return row.fyStart;
  if (column === 'changes') return changesIn(row);
  if (column === 'share') return growthShare(row);
  return row[column];
}

export function Breakdown({ rows, scenario }: { rows: ProjectionYear[]; scenario: Scenario }) {
  const { sorted, sort, toggle } = useSort(rows, breakdownValue);
  const name = SCENARIO_LABELS[scenario];
  const heading = (column: BreakdownColumn, label: string) => (
    <SortHeader column={column} label={label} numeric onSort={toggle} sort={sort} />
  );
  const phone = useIsPhone();
  if (phone) {
    // One row per year, closing value on the right, so nothing scrolls sideways.
    return (
      <section className={ui.card}>
        <h2 style={{ fontSize: '1.2rem' }}>Financial year breakdown</h2>
        <ul className={ui.list}>
          {rows.map((row) => (
            <li className={ui.row} key={row.fyStart}>
              <div className={ui.rowMain}>
                <div className={ui.rowTitle}>{financialYearLabel(row.fyStart)}</div>
                <div className={ui.rowDetail}>
                  Opens {formatLakhs(row.opening)} · adds {formatLakhs(changesIn(row))} · grows{' '}
                  {formatLakhs(row.growth)} ({formatPercent(growthShare(row))})
                </div>
              </div>
              <span className={ui.amount}>{formatLakhs(row.closing)}</span>
            </li>
          ))}
        </ul>
        <p className={ui.caption}>
          {name} scenario. The right-hand figure is each year's closing value.
        </p>
      </section>
    );
  }
  return (
    <section className={ui.card}>
      <h2 style={{ fontSize: '1.2rem' }}>Financial year breakdown</h2>
      <div aria-label="Scrollable table" className={ui.tableWrap} role="group" tabIndex={0}>
        <table className={ui.table}>
          <thead>
            <tr>
              <SortHeader column="fy" label="Financial year" onSort={toggle} sort={sort} />
              {heading('opening', 'Opening value')}
              {heading('changes', 'Contributions & changes')}
              {heading('growth', `${name} growth`)}
              {heading('closing', `${name} closing value`)}
              {heading('share', 'Growth / opening')}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => (
              <tr key={row.fyStart}>
                <td>{financialYearLabel(row.fyStart)}</td>
                <td className={ui.numeric}>{formatLakhs(row.opening)}</td>
                <td className={ui.numeric}>{formatLakhs(changesIn(row))}</td>
                <td className={ui.numeric}>{formatLakhs(row.growth)}</td>
                <td className={ui.numeric}>{formatLakhs(row.closing)}</td>
                <td className={ui.numeric}>{formatPercent(growthShare(row))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
