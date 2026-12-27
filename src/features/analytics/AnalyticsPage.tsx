import { ChartNoAxesCombined } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { debtProgress, netWorth } from '../../domain/analytics/netWorth';
import {
  financialSummary,
  financialYearsWithData,
  memberContributions,
  pmsGainTrend,
  surplusTrend,
} from '../../domain/analytics';
import {
  holdingGroups,
  holdingRows,
  isPms,
  memberPositions,
  portfolioCategories,
} from '../../domain/analytics/positions';
import { financialYearLabel, financialYearStart } from '../../domain/calendar';
import { groupXirr, returnMeasure } from '../../domain/holdings';
import { isEmptyTracker } from '../../domain/setup';
import { useBankInNetWorth, useSettings, useSpendingView, useTracker } from '../../store/tracker';
import { ColumnChart, Donut, LineChart } from '../../ui/charts';
import {
  formatCompactMoney,
  formatMoney,
  formatMonth,
  formatPercent,
  localDate,
} from '../../ui/format';
import { useFollowing } from '../../ui/today';
import { EmptyState } from '../../ui/EmptyState';
import { Metric } from '../../ui/Stat';
import ui from '../../ui/ui.module.css';
import { useIsPhone } from '../../ui/useIsPhone';
import { NetWorthHistory } from './NetWorthHistory';

type Allocation = 'all' | 'retirement';
type ReturnsView = 'holdings' | 'family';

function ViewDetails({ headers, rows }: { headers: string[]; rows: string[][] }) {
  return (
    <details className={ui.fold}>
      <summary>View details</summary>
      <div aria-label="Scrollable table" className={ui.tableWrap} role="group" tabIndex={0}>
        <table className={ui.table}>
          <thead>
            <tr>
              {headers.map((header, index) => (
                <th className={index > 0 ? ui.numeric : undefined} key={header}>
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.join('|')}>
                {row.map((cell, index) => (
                  <td className={index > 0 ? ui.numeric : undefined} key={`${index}-${cell}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

/** A chart's card. Folded, it's only its title until tapped, to keep a phone's page short. */
function ChartCard({
  title,
  action,
  fold = false,
  children,
}: {
  title: string;
  action?: ReactNode;
  fold?: boolean;
  children: ReactNode;
}) {
  if (fold) {
    return (
      <details className={`${ui.card} ${ui.fold}`}>
        <summary>{title}</summary>
        <div className={ui.foldBody}>
          {action}
          {children}
        </div>
      </details>
    );
  }
  return (
    <section className={ui.card}>
      <div className={ui.cardHeader} style={{ flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: '1.2rem' }}>{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

type Trend = 'surplus' | 'pms';

const RETURN_ROWS = 5;

const monthsLabel = (count: number, noun: string) =>
  count === 0 ? `No ${noun} entries recorded` : `Across ${count} months with ${noun} entries`;

function NothingToAnalyse() {
  return (
    <section className={ui.card}>
      <EmptyState
        action={
          <Link className={ui.button} state={{ add: 'import' }} to="/cash-flow">
            Import a statement
          </Link>
        }
        icon={ChartNoAxesCombined}
        text="Add income, spending or an investment, and this page shows your averages, trends and returns."
        title="Nothing to analyse yet"
      />
    </section>
  );
}

export function AnalyticsPage() {
  const data = useSpendingView();
  const household = useBankInNetWorth();
  const settings = useSettings();
  const today = localDate();
  const phone = useIsPhone();
  const empty = useTracker((state) => isEmptyTracker(state.data));
  const [year, setYear] = useFollowing(financialYearStart(today));
  const [allocation, setAllocation] = useState<Allocation>('all');
  const [trend, setTrend] = useState<Trend>('surplus');
  const [returnsView, setReturnsView] = useState<ReturnsView>('holdings');

  const summary = financialSummary(data, year, today);
  const worth = netWorth(data, today, { bank: household });
  const debts = debtProgress(data, today);
  const rows = holdingRows(data, today);
  const categories = portfolioCategories(
    allocation === 'all' ? rows : rows.filter((row) => row.holding.kind !== 'investment'),
  );
  const allocationTotal = categories.reduce((sum, row) => sum + row.current, 0);
  // PF, PPF and NPS accounts show as one row each, rather than by account number.
  const holdingTotals = holdingGroups(rows.map((row) => row.holding)).map((group) => {
    const members = rows.filter((row) => group.holdings.includes(row.holding));
    const sum = (pick: (row: (typeof rows)[number]) => number) =>
      members.reduce((total, row) => total + pick(row), 0);
    return {
      label:
        group.holdings.length > 1
          ? `${group.label} · ${group.holdings.length} accounts`
          : group.label,
      invested: sum((row) => row.position.invested),
      current: sum((row) => row.position.current),
      gain: sum((row) => row.position.gain),
      // Each kind measured the way that fits it: interest rate, plain gain or XIRR.
      ret: (() => {
        const first = group.holdings[0];
        const measure = first ? returnMeasure(first, settings) : 'xirr';
        if (measure === 'rate') {
          const rates = [...new Set(group.holdings.map((holding) => holding.rate))];
          return rates.length === 1 && rates[0] !== undefined
            ? `${rates[0].toFixed(2)}% p.a.`
            : 'Several rates';
        }
        if (measure === 'absolute') {
          const invested = sum((row) => row.position.invested);
          return `${formatPercent(invested > 0 ? sum((row) => row.position.gain) / invested : null, 2)} absolute`;
        }
        return `${formatPercent(
          group.holdings.length > 1
            ? groupXirr(group.holdings, data, today)
            : (members[0]?.position.xirr ?? null),
          2,
        )} XIRR`;
      })(),
    };
  });
  const returnsRows =
    returnsView === 'family'
      ? memberPositions(rows).map(({ member, invested, gain }) => ({
          label: member,
          invested,
          gain,
        }))
      : [...holdingTotals]
          .sort((a, b) => b.gain - a.gain)
          .slice(0, RETURN_ROWS)
          .map(({ label, invested, gain }) => ({ label, invested, gain }));
  const returnsPeak = Math.max(
    ...returnsRows.map((row) => row.invested + Math.max(0, row.gain)),
    1,
  );
  const members = memberContributions(data, year);
  const trendRows = trend === 'surplus' ? surplusTrend(data, year) : pmsGainTrend(data);
  // A month that isn't over would end the line in a jump, so it's only in the details.
  const unfinished =
    trend === 'surplus' && trendRows.length > 1 && trendRows.at(-1)?.month === today.slice(0, 7);
  const points = trendRows.map((row) => ({
    label: new Date(`${row.month}-01T00:00:00`).toLocaleDateString('en-IN', {
      month: 'short',
      year: '2-digit',
    }),
    value: row.value,
  }));
  // By type, such as PF or NPS: account names can be long, or account numbers.
  const retirementTotal = portfolioCategories(
    rows.filter((row) => row.holding.kind !== 'investment'),
  ).map((row) => ({ label: row.name, value: row.current }));

  const hasPms = data.holdings.some(isPms);

  if (empty) return <NothingToAnalyse />;

  return (
    <div className={ui.page}>
      <NetWorthHistory />
      <div className={ui.split}>
        <span />
        <label className={ui.caption}>
          Financial year{' '}
          <select
            className={ui.fieldSelect}
            onChange={(event) => setYear(Number(event.target.value))}
            value={year}
          >
            {financialYearsWithData(data, today).map((value) => (
              <option key={value} value={value}>
                {financialYearLabel(value)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className={ui.twoColumn}>
        <section className={ui.card}>
          <div className={ui.split}>
            <h2 style={{ fontSize: '1.2rem' }}>Financial summary</h2>
            <span className={ui.caption}>Assets, debts and returns are current</span>
          </div>
          <div className={ui.metrics}>
            <Metric label="FY income" tone={ui.gain} value={formatMoney(summary.income)} />
            <Metric label="FY expenses" tone={ui.loss} value={formatMoney(summary.expenses)} />
            <Metric
              label="FY net cash surplus"
              tone={summary.surplus < 0 ? ui.loss : ui.gain}
              value={formatMoney(summary.surplus)}
            />
            <Metric
              label="Investment returns"
              tone={ui.gain}
              value={formatMoney(summary.returns)}
            />
            <Metric
              label="Retirement funds"
              tone={ui.gain}
              value={formatMoney(summary.retirement)}
            />
            <Metric label="FY recorded contributions" value={formatMoney(summary.contributions)} />
          </div>
          {/* Phones have it in the history just above. */}
          {phone ? null : (
            <div className={ui.metric}>
              <div className={ui.split}>
                <span>Net Worth · current</span>
                <strong>{formatMoney(worth.netWorth)}</strong>
              </div>
              <div className={ui.meter} style={{ height: 7, margin: '8px 0' }}>
                <span className={ui.meterFill} style={{ width: `${worth.assetShare * 100}%` }} />
              </div>
              <div className={ui.meterLegend}>
                <span>Assets {formatMoney(worth.owned)}</span>
                <span>Debts {formatMoney(worth.debts)}</span>
              </div>
            </div>
          )}
        </section>

        <section className={ui.card}>
          <h2 style={{ fontSize: '1.2rem' }}>Average monthly snapshot</h2>
          <div className={ui.metricsTwo}>
            <Metric
              detail={monthsLabel(summary.incomeMonths, 'income')}
              label="Income average"
              tone={ui.gain}
              value={formatCompactMoney(summary.averageIncome)}
            />
            <Metric
              detail={monthsLabel(summary.expenseMonths, 'expense')}
              label="Expense average"
              value={formatCompactMoney(summary.averageExpenses)}
            />
            <Metric
              detail={monthsLabel(summary.contributionMonths, 'contribution')}
              label="Investment contributions"
              value={formatCompactMoney(summary.averageContributions)}
            />
            <Metric
              detail="Based on recorded FY totals"
              label="Expense / income"
              tone={ui.gain}
              value={formatPercent(summary.expenseRatio)}
            />
          </div>
          <details className={ui.fold}>
            <summary>About these averages</summary>
            <p className={ui.caption}>
              Each average divides the financial year's total by the months that have entries, so
              months with nothing recorded don't pull it down.
            </p>
          </details>
          <div className={ui.metric}>
            <div className={ui.split}>
              <span className={ui.caption}>Reported expenses as a share of income</span>
              <strong>{formatPercent(summary.expenseRatio)}</strong>
            </div>
            <div className={ui.meter} style={{ height: 7, marginTop: 8 }}>
              <span
                className={ui.meterFill}
                style={{ width: `${Math.min(1, summary.expenseRatio ?? 0) * 100}%` }}
              />
            </div>
          </div>
        </section>
      </div>

      <div className={ui.twoColumn}>
        <ChartCard title="FY income &amp; cash outflows">
          <ColumnChart
            bars={[
              { label: 'Income', value: summary.income },
              { label: 'Expenses', value: summary.expenses },
              ...(hasPms ? [{ label: 'Stallion', value: summary.pms }] : []),
              { label: 'NPS + PPF', value: summary.npsPpf },
              { label: 'Cash remaining', value: summary.remaining },
            ]}
            title="Income and cash outflows for the financial year"
          />
          <ViewDetails
            headers={['Item', 'Amount', 'Share of income']}
            rows={(
              [
                ['Income', summary.income],
                ['Expenses', summary.expenses],
                ...(hasPms ? [['Stallion', summary.pms] as [string, number]] : []),
                ['NPS + PPF', summary.npsPpf],
                ['Cash remaining', summary.remaining],
              ] as [string, number][]
            ).map(([label, value]) => [
              label,
              formatMoney(value),
              summary.income > 0 ? formatPercent(value / summary.income) : '—',
            ])}
          />
        </ChartCard>
        <ChartCard
          action={
            hasPms ? (
              <select
                aria-label="Trend"
                className={ui.fieldSelect}
                onChange={(event) => setTrend(event.target.value as Trend)}
                value={trend}
              >
                <option value="surplus">Monthly surplus</option>
                <option value="pms">Stallion PMS</option>
              </select>
            ) : null
          }
          fold={phone}
          title={trend === 'surplus' ? 'Monthly surplus trend' : 'Stallion PMS profit trend'}
        >
          <LineChart
            fromZero={trend === 'surplus'}
            half={!phone}
            narrow={phone}
            series={[
              {
                name: trend === 'surplus' ? 'Surplus' : 'Profit',
                points: unfinished ? points.slice(0, -1) : points,
              },
            ]}
            title="Trend by month"
          />
          {unfinished ? (
            <p className={ui.caption} style={{ margin: 0 }}>
              {formatMonth(today.slice(0, 7))} isn't over, so it joins the line once it is.
            </p>
          ) : null}
          <ViewDetails
            headers={['Month', trend === 'surplus' ? 'Surplus' : 'Profit']}
            rows={points.map((row, index) => [
              unfinished && index === points.length - 1 ? `${row.label}, so far` : row.label,
              formatMoney(row.value),
            ])}
          />
        </ChartCard>
      </div>

      <div className={ui.threeColumn}>
        <ChartCard
          action={
            <select
              aria-label="Allocation scope"
              className={ui.fieldSelect}
              onChange={(event) => setAllocation(event.target.value as Allocation)}
              value={allocation}
            >
              <option value="all">All assets</option>
              <option value="retirement">Retirement only</option>
            </select>
          }
          fold={phone}
          title="Asset allocation"
        >
          {categories.length === 0 ? (
            <p className={ui.empty}>No holdings yet.</p>
          ) : (
            <Donut
              centerLabel="Total assets"
              centerValue={formatCompactMoney(allocationTotal)}
              segments={categories.map((row) => ({ label: row.name, value: row.current }))}
              title="Asset allocation"
            />
          )}
          <ViewDetails
            headers={['Asset', 'Invested', 'Current', 'Share']}
            rows={categories.map((row) => [
              row.name,
              formatMoney(row.invested),
              formatMoney(row.current),
              formatPercent(allocationTotal > 0 ? row.current / allocationTotal : 0),
            ])}
          />
        </ChartCard>
        <ChartCard
          action={
            <select
              aria-label="Returns view"
              className={ui.fieldSelect}
              onChange={(event) => setReturnsView(event.target.value as ReturnsView)}
              value={returnsView}
            >
              <option value="holdings">Returns vs invested</option>
              <option value="family">Family split</option>
            </select>
          }
          fold={phone}
          title="Investment returns"
        >
          {returnsRows.length === 0 ? (
            <p className={ui.empty}>No holdings yet.</p>
          ) : (
            <ul className={ui.list}>
              {returnsRows.map((row) => (
                <li className={ui.row} key={row.label}>
                  <div className={ui.rowMain}>
                    <div className={ui.rowTitle}>{row.label}</div>
                    <div className={ui.rowDetail}>Invested {formatCompactMoney(row.invested)}</div>
                    <div className={ui.stack} style={{ marginTop: 6 }}>
                      <span
                        className={ui.stackInvested}
                        style={{ width: `${(row.invested / returnsPeak) * 100}%` }}
                      />
                      <span
                        className={ui.stackGain}
                        style={{ width: `${(Math.max(0, row.gain) / returnsPeak) * 100}%` }}
                      />
                    </div>
                  </div>
                  <span className={`${ui.amount} ${row.gain < 0 ? ui.loss : ui.gain}`}>
                    {formatMoney(row.gain)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {returnsView === 'holdings' && holdingTotals.length > RETURN_ROWS ? (
            <div className={ui.caption}>
              Showing top {RETURN_ROWS} of {holdingTotals.length}. View details shows all.
            </div>
          ) : null}
          <ViewDetails
            headers={['Holding', 'Invested', 'Current', 'Gain', 'Return']}
            rows={holdingTotals.map((row) => [
              row.label,
              formatMoney(row.invested),
              formatMoney(row.current),
              formatMoney(row.gain),
              row.ret,
            ])}
          />
        </ChartCard>
        <ChartCard fold={phone} title="Debt reduction progress">
          <div className={ui.meter} style={{ height: 22, borderRadius: 8 }}>
            <span className={ui.meterFill} style={{ width: `${debts.paidShare * 100}%` }} />
            <span className={ui.meterDebt} style={{ flex: 1 }} />
          </div>
          <div className={ui.metricsTwo}>
            <Metric
              detail={formatPercent(debts.paidShare)}
              label="Paid"
              value={formatMoney(debts.paid)}
            />
            <Metric
              detail={formatPercent(1 - debts.paidShare)}
              label="Remaining"
              value={formatMoney(debts.remaining)}
            />
          </div>
        </ChartCard>
      </div>

      <div className={ui.twoColumn}>
        <ChartCard fold={phone} title="Retirement funds by type">
          {retirementTotal.length === 0 ? (
            <p className={ui.empty}>No retirement accounts yet.</p>
          ) : (
            <ColumnChart bars={retirementTotal} title="Retirement funds" />
          )}
        </ChartCard>
        <ChartCard fold={phone} title="Family member contributions">
          <div className={ui.caption}>{financialYearLabel(year)}</div>
          {members.length === 0 ? (
            <p className={ui.empty}>No contributions in {formatMonth(today.slice(0, 7))}'s year.</p>
          ) : (
            <ul className={ui.list}>
              {members.map((row) => (
                <li className={ui.row} key={row.member}>
                  <div className={ui.rowMain}>{row.member}</div>
                  <span className={ui.amount}>{formatMoney(row.amount)}</span>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </div>
    </div>
  );
}
