import { ChevronRight, CreditCard, TrendingUp } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { attentionItems } from '../../domain/analytics/attention';
import {
  trackingStart,
  investedFromIncome,
  withdrawnToBank,
  borrowedToBank,
} from '../../domain/analytics/flows';
import {
  holdingRows,
  portfolioCategories,
  type CategoryRow,
} from '../../domain/analytics/positions';
import {
  isRepayment,
  repaymentsByMonth,
  withoutRepayments,
} from '../../domain/analytics/repayments';
import { monthBank, NO_BANK } from '../../domain/analytics/netWorth';
import { monthlyOverview, overviewTrends } from '../../domain/analytics';
import { budgetReminders } from '../../domain/budget';
import { monthlyTrend } from '../../domain/cashflow';
import { pendingOccurrences } from '../../domain/recurring';
import { isEmptyTracker } from '../../domain/setup';
import { paidShare, summarizeLoans, totalOutstanding, greeting } from '../../domain/summary';
import { useSpendingView, useTracker, useView } from '../../store/tracker';
import { chartColor, Donut } from '../../ui/charts';
import {
  formatAmount,
  formatCompactMoney,
  formatMoney,
  formatMonth,
  formatPercent,
  localDate,
  signedMoney,
} from '../../ui/format';
import ui from '../../ui/ui.module.css';
import styles from './Dashboard.module.css';
import { useIsPhone } from '../../ui/useIsPhone';
import { useMedia } from '../../ui/useMedia';
import { EmptyState } from '../../ui/EmptyState';
import { GoalsTile } from '../goals/GoalsTile';
import { MonthRing } from './MonthRing';
import homeStyles from './Home.module.css';
import { NetWorthHero } from './NetWorthHero';
import { ComingUp, RecentEntries } from './HomeLists';
import { InsightsCard } from '../insights/InsightsCard';
import { RecapCard } from '../insights/MonthRecap';
import { InstallCard } from '../install/InstallPrompts';
import { EmiActions, useHiddenEmis } from './EmiActions';
import { PayoutActions } from '../investments/PayoutActions';
import { MaturityActions } from '../investments/MaturityActions';
import { GettingStartedGate } from './GettingStartedGate';
import { TrendChart } from './TrendChart';
import { HomeSections } from './HomeSections';

/** Portfolio rows on the dashboard: more on wide screens, where it sits beside the taller chart. */
/** Home shows the largest few; Wealth has them all. */
const DASHBOARD_CATEGORIES = { narrow: 3, wide: 7 };
/** The income chart shows the same six months on every screen. */
const CHART_MONTHS = 6;
type SortKey = 'size' | 'gain';

function PortfolioRow({ row, peak, index }: { row: CategoryRow; peak: number; index: number }) {
  const scale = (value: number) => `${(Math.max(0, value) / peak) * 100}%`;
  return (
    <Link className={ui.barRow} state={{ open: row.name }} to="/investments">
      <span className={ui.barName}>
        <i className={ui.dot} style={{ background: chartColor(index) }} />
        <strong>{row.name}</strong>
      </span>
      <span
        className={ui.stack}
        title={`Invested ${formatMoney(row.invested)} · Gain ${formatMoney(row.gain)}`}
      >
        <span
          className={ui.stackInvested}
          style={{ width: scale(Math.min(row.invested, row.current)) }}
        />
        <span className={ui.stackGain} style={{ width: scale(row.gain) }} />
      </span>
      <strong className={ui.barValue}>{formatCompactMoney(row.current)}</strong>
      <span className={`${ui.barGain} ${row.gain < 0 ? ui.loss : ui.gain}`}>
        {signedMoney(row.gain)} · {formatPercent(row.absolute)}
      </span>
    </Link>
  );
}

export function Dashboard({ name = '' }: { name?: string }) {
  const data = useView();
  const household = useTracker((state) => state.data);
  const syncedAt = useTracker((state) => state.syncedAt);
  const accessRequests = useTracker((state) => state.accessRequests);
  const canEdit = useTracker((state) => state.canEdit);
  const empty = isEmptyTracker(household);
  const phone = useIsPhone();
  // The width where the chart and portfolio sit side by side.
  const wide = useMedia('(min-width: 1000px)');
  const today = localDate();
  const month = today.slice(0, 7);
  const [sort, setSort] = useState<SortKey>('size');

  // Spending figures count each closed month's house expense.
  const spending = useSpendingView();
  const overview = useMemo(() => monthlyOverview(spending, month, today), [spending, month, today]);
  const trends = useMemo(() => overviewTrends(spending, month, today), [spending, month, today]);
  const loans = summarizeLoans(data, today);
  const outstanding = totalOutstanding(loans);

  const pendingCount = useMemo(
    () =>
      pendingOccurrences(
        {
          rules: data.recurringRules,
          occurrences: data.recurringOccurrences,
          income: data.income,
          expenses: data.expenses,
          loans: data.loans,
        },
        today,
      ).length,
    [data, today],
  );
  const synced = syncedAt ? localDate(syncedAt) : null;
  const flagged = useMemo(
    () => attentionItems(data, household, today, pendingCount, synced),
    [data, household, today, pendingCount, synced],
  );
  const reminders = useMemo(() => budgetReminders(household, today), [household, today]);
  const { hide, isHidden } = useHiddenEmis();
  const attention = [
    ...accessRequests.map(({ email }) => ({
      label: `${email} wants access`,
      path: '/settings',
      state: { panel: 'family' as const },
    })),
    ...flagged.filter(({ emi }) => !emi || emi.missed || !isHidden(emi.loanId, emi.date)),
    ...reminders.map(({ line, month: due, amount }) => ({
      label: `${line.name} due ${due === month ? 'this month' : `in ${formatMonth(due).split(' ')[0]}`}, ${formatMoney(amount)}`,
      path: '/analytics/budget',
      state: { open: line.id },
    })),
  ];

  const rows = holdingRows(data, today);
  const categories = portfolioCategories(rows).sort((a, b) =>
    sort === 'gain' ? b.gain - a.gain : b.current - a.current,
  );
  const shown = categories.slice(0, wide ? DASHBOARD_CATEGORIES.wide : DASHBOARD_CATEGORIES.narrow);
  const peak = Math.max(...categories.map((row) => Math.max(row.invested, row.current)), 1);
  const portfolioCurrent = rows.reduce((sum, row) => sum + row.position.current, 0);
  const portfolioInvested = rows.reduce((sum, row) => sum + row.position.invested, 0);
  const portfolioGain = rows.reduce((sum, row) => sum + row.position.gain, 0);
  const portfolioPaidOut = Math.round(portfolioGain - (portfolioCurrent - portfolioInvested));

  // Money in the bank is the household's, so one person's view leaves it out.
  const bank = useMemo(
    () => (data === household ? monthBank(household, month) : NO_BANK),
    [data, household, month],
  );
  const invested = investedFromIncome(data);
  // From when tracking began: months before it have no income or spending to compare.
  const since = trackingStart(data) ?? month;
  // Spending without loan repayments, which show as their own part of each bar.
  const repaid = repaymentsByMonth(spending);
  const trend = monthlyTrend(withoutRepayments(spending), month, CHART_MONTHS)
    .filter((row) => row.month >= since)
    .map((row) => ({
      ...row,
      emis: repaid.get(row.month) ?? 0,
      invested: invested.get(row.month) ?? 0,
    }));
  const firstTrend = trend[0]?.month ?? month;
  // Where one month's income went: the last complete month, or this one while it's the only one.
  const splitMonth = trend.length > 1 ? (trend.at(-2)?.month ?? month) : month;
  const inSplit = (row: { date: string }) => row.date.startsWith(splitMonth);
  const splitRows = spending.expenses.filter(inSplit);
  const splitEmis = splitRows
    .filter((row) => isRepayment(row, spending.loans))
    .reduce((total, row) => total + row.amount, 0);
  const splitSpent = splitRows.reduce((total, row) => total + row.amount, 0) - splitEmis;
  const splitIncome = spending.income.filter(inSplit).reduce((total, row) => total + row.amount, 0);
  const splitInvested = invested.get(splitMonth) ?? 0;
  // Money back from investments and loans received reach the bank too, so they're part of what
  // the month had to spend, as on Money.
  const splitOther =
    (withdrawnToBank(data).get(splitMonth) ?? 0) + (borrowedToBank(data).get(splitMonth) ?? 0);
  const splitIn = splitIncome + splitOther;
  const splitName = splitOther > 0 ? 'money' : 'income';
  const splitLeft = splitIn - splitSpent - splitEmis - splitInvested;

  const trendCard = (
    <section className={ui.card}>
      <div className={ui.cardHeader}>
        <div>
          <h2>Income vs expenses and investing</h2>
          <div className={ui.caption}>
            {trend.length > 1
              ? `Last ${trend.length} months · ${formatMonth(firstTrend)} – ${formatMonth(month)}`
              : formatMonth(month)}
          </div>
        </div>
        {phone ? null : (
          <Link className={ui.textLink} to="/analytics">
            View details ›
          </Link>
        )}
      </div>
      <TrendChart months={trend} />
      {phone ? <p className={ui.caption}>Tap a month to see its amounts.</p> : null}
      {!phone && splitIn > 0 ? (
        <div className={styles.split}>
          <h3 className={ui.label}>
            Where {formatMonth(splitMonth)}
            {splitMonth === month ? ' so far' : ''} {splitName} went
          </h3>
          {splitOther > 0 ? (
            <p className={ui.caption} style={{ margin: 0 }}>
              {formatMoney(Math.round(splitIncome))} income and{' '}
              {formatMoney(Math.round(splitOther))} from investments or loans.
            </p>
          ) : null}
          <Donut
            centerLabel={splitOther > 0 ? 'Money in' : 'Income'}
            centerValue={formatAmount(Math.round(splitIn))}
            segments={[
              { label: 'Spending', value: splitSpent, color: 'var(--series-expense)' },
              { label: 'EMIs', value: splitEmis, color: 'var(--loss)' },
              { label: 'Invested', value: splitInvested, color: 'var(--scenario-base)' },
              {
                label: 'Added to bank',
                value: Math.max(0, splitLeft),
                color: 'var(--series-income)',
              },
            ].filter((row) => row.value > 0)}
            title={`Where ${formatMonth(splitMonth)} ${splitName} went`}
          />
          {splitLeft < 0 ? (
            <p className={ui.caption} style={{ margin: 0 }}>
              {formatMoney(Math.round(-splitLeft))} more went out than came in.
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );

  const portfolioCard = (
    <section className={ui.card}>
      {/* On phones the sort stays beside the title, with shorter words, not on a line of its own. */}
      <div className={ui.cardHeader} style={phone ? undefined : { flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          <h2 className={ui.cardTitle}>Investment portfolio</h2>
          <div className={ui.caption}>Value and returns</div>
        </div>
        {rows.length > 1 ? (
          <label className={`${ui.caption} ${ui.inlineSort}`}>
            <span className={phone ? ui.visuallyHidden : undefined}>Sort by</span>
            <select
              className={ui.fieldSelect}
              onChange={(event) => setSort(event.target.value as SortKey)}
              value={sort}
            >
              <option value="size">{phone ? 'By size' : 'Portfolio size'}</option>
              <option value="gain">{phone ? 'By gain' : 'Gain'}</option>
            </select>
          </label>
        ) : null}
      </div>
      {rows.length === 0 ? null : (
        <div className={ui.metric}>
          <div className={ui.metricsThree}>
            <div>
              <div className={ui.label}>Current value</div>
              <div className={ui.metricValue}>{formatCompactMoney(portfolioCurrent)}</div>
            </div>
            <div>
              <div className={ui.label}>Invested</div>
              <div className={ui.metricValue}>{formatCompactMoney(portfolioInvested)}</div>
            </div>
            <div>
              <div className={ui.label}>Total gain</div>
              <div className={`${ui.metricValue} ${portfolioGain < 0 ? ui.loss : ui.gain}`}>
                {signedMoney(portfolioGain)}
              </div>
              <div className={`${ui.caption} ${portfolioGain < 0 ? ui.loss : ui.gain}`}>
                {formatPercent(portfolioInvested > 0 ? portfolioGain / portfolioInvested : null)}
              </div>
            </div>
          </div>
          {portfolioPaidOut > 0 ? (
            <div className={ui.caption}>
              The gain counts {formatMoney(portfolioPaidOut)} already paid out to you.
            </div>
          ) : null}
          <div className={ui.legendRow}>
            <span>
              <i className={ui.stackInvested} /> Invested
            </span>
            <span>
              <i className={ui.stackGain} /> Gain
            </span>
          </div>
        </div>
      )}
      {shown.length === 0 ? (
        <EmptyState
          action={
            <Link className={ui.quiet} state={{ add: 'investment' }} to="/investments">
              Add your first investment
            </Link>
          }
          icon={TrendingUp}
          text="See their value and returns here."
          title="No investments recorded yet."
        />
      ) : (
        <div className={ui.barList}>
          {shown.map((row, index) => (
            <PortfolioRow index={index} key={row.name} peak={peak} row={row} />
          ))}
        </div>
      )}
      {categories.length > 0 ? (
        <Link className={ui.textLinkCenter} to="/investments">
          {categories.length > shown.length
            ? `See all ${categories.length} on Wealth ›`
            : 'Open Wealth ›'}
        </Link>
      ) : null}
    </section>
  );

  const debtCard = (
    <section className={ui.card}>
      <div className={ui.cardHeader}>
        <h2 className={ui.cardTitle}>Debt summary</h2>
        {loans.length > 0 ? (
          <div className={ui.alignEnd}>
            <div className={ui.label}>Total outstanding</div>
            <strong>{formatMoney(outstanding)}</strong>
          </div>
        ) : null}
      </div>
      {loans.length === 0 ? (
        <EmptyState
          action={
            <Link className={ui.quiet} state={{ add: true }} to="/debts">
              Add your first loan
            </Link>
          }
          icon={CreditCard}
          text="Track what's left and how much you've paid."
          title="No loans recorded yet."
        />
      ) : (
        <div className={ui.twoColumn}>
          {loans.map(({ id, type, ledger, error }, index) => (
            <Link className={ui.linkCard} key={id} to="/debts">
              <div className={ui.split}>
                <strong>
                  <i className={ui.dot} style={{ background: chartColor(index) }} />
                  {type}
                </strong>
                <span className={ui.chip}>
                  {formatPercent(outstanding > 0 ? (ledger?.remaining ?? 0) / outstanding : 0)} of
                  total debt
                </span>
              </div>
              <div className={ui.metricValue}>{ledger ? formatMoney(ledger.remaining) : error}</div>
              {ledger ? (
                <>
                  <div className={ui.meter} style={{ height: 5, margin: '8px 0 4px' }}>
                    <span
                      className={ui.meterFill}
                      style={{ width: `${paidShare(ledger) * 100}%` }}
                    />
                  </div>
                  <div className={ui.meterLegend}>
                    <span>Paid: {formatPercent(paidShare(ledger))}</span>
                    <span className={ui.textLink}>
                      View details <ChevronRight size={12} />
                    </span>
                  </div>
                </>
              ) : null}
            </Link>
          ))}
        </div>
      )}
    </section>
  );

  // What needs attention: a bell with a count beside the greeting, opening this list.
  const attentionList =
    attention.length > 0 ? (
      <ul className={ui.list}>
        {attention.map((item) => {
          const review = (
            <Link
              aria-label={`Review: ${item.label}`}
              className={ui.textLink}
              state={item.state}
              to={item.path}
            >
              Review ›
            </Link>
          );
          const emi = 'emi' in item ? item.emi : undefined;
          const payout = 'payout' in item ? item.payout : undefined;
          const maturity = 'maturity' in item ? item.maturity : undefined;
          return (
            <li className={ui.row} key={item.label}>
              <span className={ui.rowMain}>{item.label}</span>
              {payout ? (
                <PayoutActions fallback={review} label={item.label} payout={payout} />
              ) : maturity ? (
                <MaturityActions fallback={review} label={item.label} maturity={maturity} />
              ) : emi ? (
                <EmiActions
                  date={emi.date}
                  fallback={review}
                  label={item.label}
                  loanId={emi.loanId}
                  missed={emi.missed}
                  onHide={() => hide(emi.loanId, emi.date)}
                />
              ) : (
                review
              )}
            </li>
          );
        })}
      </ul>
    ) : null;

  return (
    <div className={ui.page}>
      <HomeSections
        attention={{ count: attention.length, list: attentionList }}
        greeting={
          <h1 className={homeStyles.greeting}>
            <span>
              {greeting(new Date().getHours(), '').replace(/,\s*$/, '')} ·{' '}
              {new Date().toLocaleDateString('en-IN', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
            </span>
            {greeting(0, name).includes(',') ? (
              <strong>{greeting(0, name).split(', ')[1]}</strong>
            ) : null}
          </h1>
        }
        bare={empty}
        intro={
          <>
            <GettingStartedGate accountName={name} />
            {empty && !canEdit ? (
              <section className={ui.card}>
                <EmptyState
                  icon={TrendingUp}
                  text="Your family's figures show here once they're added."
                  title="Nothing recorded yet"
                />
              </section>
            ) : null}
          </>
        }
        prompts={
          <>
            <RecapCard />
            <InstallCard />
          </>
        }
        sections={{
          netWorth: <NetWorthHero data={data} today={today} />,
          month: (
            <MonthRing
              bank={bank}
              income={overview.close.income}
              invested={invested.get(month) ?? 0}
              month={month}
              returned={withdrawnToBank(data).get(month) ?? 0}
              borrowed={borrowedToBank(data).get(month) ?? 0}
              repaid={overview.repaid}
              spent={overview.spent}
              spentChange={trends.expenses.change}
            />
          ),
          insights: <InsightsCard />,
          comingUp: <ComingUp data={household} today={today} />,
          recent: <RecentEntries data={data} />,
          goals: <GoalsTile />,
          // Income, spending or money invested: without any, the chart would be blank.
          income: trend.some((row) => row.income || row.expenses || row.emis || row.invested)
            ? trendCard
            : null,
          portfolio: portfolioCard,
          debts: debtCard,
        }}
      />
    </div>
  );
}
