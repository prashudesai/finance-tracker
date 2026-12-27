import {
  CalendarClock,
  Pencil,
  PiggyBank,
  RotateCcw,
  Sunset,
  Trash2,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import {
  goalInputs,
  goalPlan,
  monthsUntil,
  planGoal,
  portfolioInputs,
  type GoalPlan,
} from '../../domain/goals';
import { holdingGroups } from '../../domain/analytics/positions';
import { averagedFrom } from '../../domain/analytics/flows';
import { holdingValue } from '../../domain/holdings';
import { addMonths } from '../../domain/calendar';
import type { Goal } from '../../schema/records';
import { useSpendingHousehold, useTracker } from '../../store/tracker';
import { formatAmount, formatShortMonthYear, localDate } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import { timeFrom } from '../insights/insightText';
import { GoalRing } from './GoalRing';
import { STATUS_LABELS, STATUS_TONES } from './goalText';
import styles from './Goals.module.css';
import type { GoalRow } from './useGoalPlans';
import type { RetirementSummary } from './useRetirementSummary';

export const monthOf = (date: string) => formatShortMonthYear(date.slice(0, 7));
export const percent = (share: number) => `${Math.round(Math.min(share, 9.99) * 100)}%`;

export function StatusChip({ status }: { status: GoalPlan['status'] }) {
  return (
    <span className={styles.status} data-tone={STATUS_TONES[status]}>
      {STATUS_LABELS[status]}
    </span>
  );
}

/** One line that says what to do, or that nothing needs doing. */
function nextStep(goal: Goal, plan: GoalPlan, today: string) {
  if (plan.status === 'reached') {
    return goal.kind === 'portfolio'
      ? 'Target reached. Well done.'
      : 'Fully funded. Keep it where it is until you need it.';
  }
  if (!goal.targetDate) {
    return plan.reachedBy
      ? `At your current pace you'll get there by ${formatShortMonthYear(plan.reachedBy)}, in ${timeFrom(monthsUntil(today, `${plan.reachedBy}-01`))}.`
      : "At your current pace it won't get there. Invest more each month, or lower the target.";
  }
  if (plan.extraMonthly === null)
    return 'The date has passed. Move it, or mark it done by deleting it.';
  if (plan.extraMonthly <= 0) {
    return plan.reachedBy && plan.reachedBy < goal.targetDate.slice(0, 7)
      ? `On track, and could be ready by ${formatShortMonthYear(plan.reachedBy)}.`
      : 'On track at your current pace.';
  }
  const later = plan.reachedBy
    ? ` As it stands, it gets there by ${formatShortMonthYear(plan.reachedBy)}.`
    : '';
  return `${goal.kind === 'portfolio' ? 'Save' : 'Add'} ${formatAmount(plan.extraMonthly)} more a month to reach it on time.${later}`;
}

/** One goal: where it stands, what to do, and what a change would do. */
export function GoalDetail({ goal, onEdit }: { goal: Goal; onEdit: () => void }) {
  const data = useSpendingHousehold();
  const today = localDate();
  const plan = goalPlan(goal, data, today);
  const inputs = goalInputs(goal, data, today);
  const portfolio = goal.kind === 'portfolio' ? portfolioInputs(goal, data, today) : null;
  const months = inputs.months ?? 0;
  const baseReturn = inputs.expectedReturn;
  const baseMonthly = Math.round(inputs.monthly);
  // The same plan with this month's leftover invested too, to show what that would change.
  const fasterPlan =
    portfolio && portfolio.uninvested > 0 && plan.status !== 'reached'
      ? planGoal({ ...inputs, monthly: inputs.monthly + portfolio.uninvested }, today)
      : null;
  const faster =
    fasterPlan?.reachedBy && (!plan.reachedBy || fasterPlan.reachedBy < plan.reachedBy)
      ? fasterPlan.reachedBy
      : null;

  // What-if: change the monthly amount, the date or the return, without saving anything.
  const [monthly, setMonthly] = useState(baseMonthly);
  const [shift, setShift] = useState(0);
  const [rate, setRate] = useState(baseReturn);
  const changed = monthly !== baseMonthly || shift !== 0 || rate !== baseReturn;
  const whatIfDate = goal.targetDate ? addMonths(goal.targetDate, shift * 12) : null;
  const whatIf = planGoal(
    {
      ...inputs,
      monthly,
      expectedReturn: rate,
      months: whatIfDate ? monthsUntil(today, whatIfDate) : null,
    },
    today,
  );
  // Room to try investing everything left over, and more.
  const sliderNeed = Math.max(
    (plan.monthly + (plan.extraMonthly ?? 0)) * 2,
    (plan.monthly + (portfolio?.uninvested ?? 0)) * 1.5,
  );
  const sliderTop = Math.max(50_000, Math.ceil(sliderNeed / 5_000) * 5_000);

  const tone = STATUS_TONES[plan.status];

  return (
    <div className={ui.page}>
      <div className={`${ui.hero} ${styles.detailHero}`}>
        <GoalRing kind={goal.kind} progress={plan.progress} tone={tone} />
        <div>
          <div className={styles.percent}>{percent(plan.progress)}</div>
          <div className={ui.caption}>
            of {formatAmount(plan.needed)} {portfolio ? 'reached' : 'set aside'}
          </div>
          <StatusChip status={plan.status} />
        </div>
      </div>

      {portfolio ? (
        <ul className={styles.storyCards}>
          <li>
            <Wallet aria-hidden="true" size={18} />
            <span>
              <span>
                {goal.measure === 'investments' ? 'Investments' : 'Net worth'} today{' '}
                <strong>{formatAmount(plan.saved)}</strong>, target {formatAmount(goal.target)}
              </span>
              <small>
                {goal.measure === 'investments'
                  ? 'Everything you have invested'
                  : portfolio.bank > 0
                    ? `Investments ${formatAmount(portfolio.investments)} and bank ${formatAmount(portfolio.bank)}, less loans of ${formatAmount(portfolio.debts)}`
                    : `Your investments, ${formatAmount(portfolio.investments)}, less loans of ${formatAmount(portfolio.debts)}`}
              </small>
            </span>
          </li>
          <li>
            <PiggyBank aria-hidden="true" size={18} />
            <span>
              <span>
                Savings contributions of about <strong>{formatAmount(portfolio.monthly)}</strong> a
                month
              </span>
              <small>
                {portfolio.averages
                  ? `Everything you invested each month, averaged ${portfolio.averages.since > averagedFrom(today.slice(0, 7)) ? `since you started tracking in ${formatShortMonthYear(portfolio.averages.since)}` : 'over the last 12 months'}. Over the last ${portfolio.averages.months} month${portfolio.averages.months === 1 ? '' : 's'}, income ${formatAmount(portfolio.averages.income)} less spending ${formatAmount(portfolio.averages.expenses)} leaves ${formatAmount(portfolio.averages.surplus)}`
                  : 'Record income, expenses and contributions to see this'}
                {portfolio.uninvested > 0
                  ? `, so about ${formatAmount(portfolio.uninvested)} a month stays in the bank and isn't counted in this monthly pace`
                  : ''}
                {portfolio.principal > 0
                  ? `. Loans also shrink by about ${formatAmount(portfolio.principal)} a month`
                  : ''}
              </small>
            </span>
          </li>
          <li>
            <TrendingUp aria-hidden="true" size={18} />
            <span>
              <span>
                Growing at <strong>{plan.expectedReturn}%</strong> a year
              </span>
              <small>
                {goal.expectedReturn === undefined
                  ? 'A mix of market and fixed returns. Change it in Edit.'
                  : 'The return you chose'}
              </small>
            </span>
          </li>
        </ul>
      ) : (
        <ul className={styles.storyCards}>
          <li>
            <CalendarClock aria-hidden="true" size={18} />
            <span>
              <span>
                {formatAmount(goal.target)} today is <strong>{formatAmount(plan.needed)}</strong> by{' '}
                {goal.targetDate ? monthOf(goal.targetDate) : ''}
              </span>
              <small>Prices rising {goal.inflation}% a year</small>
            </span>
          </li>
          <li>
            <Wallet aria-hidden="true" size={18} />
            <span>
              <span>
                <strong>{formatAmount(plan.saved)}</strong> set aside, plus{' '}
                {formatAmount(plan.monthly)} a month
              </span>
              <small>
                From {goal.funding.length} investment{goal.funding.length === 1 ? '' : 's'}
              </small>
            </span>
          </li>
          <li>
            <TrendingUp aria-hidden="true" size={18} />
            <span>
              <span>
                Heading for <strong>{formatAmount(plan.projected)}</strong>
                {plan.projected >= plan.needed
                  ? `, ${formatAmount(plan.projected - plan.needed)} to spare`
                  : `, ${formatAmount(plan.needed - plan.projected)} short`}
              </span>
              <small>
                At {plan.expectedReturn}% a year
                {goal.expectedReturn === undefined ? ', automatic for the time left' : ''}
              </small>
            </span>
          </li>
        </ul>
      )}
      <p className={styles.fix} data-tone={tone}>
        {nextStep(goal, plan, today)}
        {faster ? (
          <small className={styles.sooner}>
            Investing the {formatAmount(portfolio?.uninvested ?? 0)} left over each month too would
            get there by {formatShortMonthYear(faster)}.
          </small>
        ) : null}
      </p>

      <section aria-label="What if" className={styles.whatIf}>
        <div className={ui.split}>
          <strong>What if…</strong>
          {changed ? (
            <button
              className={styles.reset}
              onClick={() => {
                setMonthly(baseMonthly);
                setShift(0);
                setRate(baseReturn);
              }}
              type="button"
            >
              <RotateCcw aria-hidden="true" size={13} /> Reset
            </button>
          ) : null}
        </div>
        <label className={styles.slider}>
          <span>
            {portfolio ? 'Savings contributions a month' : 'Each month'}{' '}
            <b>{formatAmount(monthly)}</b>
          </span>
          <input
            max={sliderTop}
            min={0}
            onChange={(event) => setMonthly(Number(event.target.value))}
            step={500}
            type="range"
            value={Math.min(monthly, sliderTop)}
          />
        </label>
        {whatIfDate ? (
          <label className={styles.slider}>
            <span>
              Needed by <b>{monthOf(whatIfDate)}</b>
            </span>
            <input
              max={10}
              min={-Math.min(5, Math.floor(months / 12))}
              onChange={(event) => setShift(Number(event.target.value))}
              step={1}
              type="range"
              value={shift}
            />
          </label>
        ) : null}
        <label className={styles.slider}>
          <span>
            Return each year <b>{rate}%</b>
          </span>
          <input
            max={15}
            min={4}
            onChange={(event) => setRate(Number(event.target.value))}
            step={0.5}
            type="range"
            value={rate}
          />
        </label>
        <p aria-live="polite" className={ui.caption} style={{ margin: 0 }}>
          {changed ? (
            <>
              <StatusChip status={whatIf.status} />{' '}
              {whatIfDate
                ? `Heading for ${formatAmount(whatIf.projected)} of ${formatAmount(whatIf.needed)}. ${whatIf.extraMonthly ? `Still ${formatAmount(whatIf.extraMonthly)} a month short.` : ''}`
                : whatIf.reachedBy
                  ? `Gets there by ${formatShortMonthYear(whatIf.reachedBy)}, in ${timeFrom(monthsUntil(today, `${whatIf.reachedBy}-01`))}.`
                  : "Doesn't get there within 50 years."}
            </>
          ) : (
            'Move a slider to see how the plan changes. Nothing is saved.'
          )}
        </p>
      </section>

      <FundedFrom goal={goal} />

      <GoalActions goal={goal} onEdit={onEdit} />
      <p className={ui.caption}>
        Projections assume a steady return each year, which markets never give. Review your goals
        when your plans change.
      </p>
    </div>
  );
}

/** What's set aside for a goal, accounts of one kind together. */
function FundedFrom({ goal }: { goal: Goal }) {
  const data = useSpendingHousehold();
  const today = localDate();
  if (goal.funding.length === 0) return null;
  return (
    <section>
      <h3 className={ui.label}>Funded from</h3>
      <ul className={ui.list}>
        {holdingGroups(
          goal.funding.flatMap(({ holdingId }) =>
            data.holdings.filter((row) => row.id === holdingId),
          ),
        ).map((group) => {
          const shares = group.holdings.map(
            (holding) => goal.funding.find((row) => row.holdingId === holding.id)?.share ?? 0,
          );
          const value = group.holdings.reduce(
            (sum, holding, index) =>
              sum + holdingValue(holding, data, today) * (shares[index] ?? 0),
            0,
          );
          const same = shares.every((share) => share === shares[0]);
          const share = `${Math.round((shares[0] ?? 0) * 1000) / 10}%`;
          return (
            <li className={ui.row} key={group.key}>
              <div className={ui.rowMain}>
                <div className={ui.rowTitle}>{group.label}</div>
                <div className={ui.rowDetail}>
                  {group.holdings.length === 1
                    ? `${share} of it`
                    : same
                      ? `${share} of ${group.holdings.length} accounts`
                      : `Part of ${group.holdings.length} accounts`}
                </div>
              </div>
              <span className={ui.amount}>{formatAmount(value)}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function GoalActions({ goal, onEdit }: { goal: Goal; onEdit: () => void }) {
  const commit = useTracker((state) => state.commit);
  const remove = () => {
    if (!window.confirm(`Delete the goal ${goal.name}? Your investments stay as they are.`)) return;
    commit([{ type: 'delete', collection: 'goals', id: goal.id }]);
  };
  return (
    <div className={ui.actions}>
      <button className={ui.quiet} onClick={onEdit} type="button">
        <Pencil aria-hidden="true" size={15} /> Edit
      </button>
      <button className={ui.quiet} onClick={remove} type="button">
        <Trash2 aria-hidden="true" size={15} /> Delete
      </button>
    </div>
  );
}

/**
 * A retirement goal once the planner is filled in: the planner's own figures, so retirement has
 * one answer, with the way there to change them.
 */
export function PlannerGoalDetail({
  goal,
  plan,
  planner,
  onEdit,
  onPlanner,
}: Pick<GoalRow, 'goal' | 'plan'> & {
  planner: RetirementSummary;
  onEdit: () => void;
  onPlanner: () => void;
}) {
  const tone = STATUS_TONES[plan.status];
  const { extraMonthly } = plan;
  return (
    <div className={ui.page}>
      <div className={`${ui.hero} ${styles.detailHero}`}>
        <GoalRing kind={goal.kind} progress={plan.progress} tone={tone} />
        <div>
          <div className={styles.percent}>{percent(plan.progress)}</div>
          <div className={ui.caption}>
            On course for {formatAmount(plan.projected)} of the {formatAmount(plan.needed)} needed
            {planner.year ? ` in ${planner.year}` : ''}
          </div>
          <StatusChip status={plan.status} />
        </div>
      </div>
      <p className={styles.fix} data-tone={tone}>
        {planner.gap <= 0
          ? 'On course to last as long as you planned.'
          : extraMonthly
            ? `Invest about ${formatAmount(extraMonthly)} more a month to close the ${formatAmount(planner.gap)} gap.`
            : `${formatAmount(planner.gap)} short of what it needs.`}
      </p>
      <p className={ui.caption} style={{ margin: 0 }}>
        These come from your retirement planner, which works out what you need from your spending
        and dates. The {formatAmount(goal.target)} target typed for this goal isn't used while the
        planner is filled in.
      </p>
      <div className={ui.actions}>
        <button className={ui.button} onClick={onPlanner} type="button">
          <Sunset aria-hidden="true" size={15} /> Open the retirement planner
        </button>
      </div>
      <FundedFrom goal={goal} />
      <GoalActions goal={goal} onEdit={onEdit} />
    </div>
  );
}
