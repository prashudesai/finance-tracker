import { PiggyBank, Plus } from 'lucide-react';
import { useState } from 'react';
import { monthsUntil, overAssigned, unassignedValue } from '../../domain/goals';
import type { Goal } from '../../schema/records';
import { useSpendingHousehold } from '../../store/tracker';
import { EmptyState } from '../../ui/EmptyState';
import { formatAmount, formatShortMonthYear, localDate } from '../../ui/format';
import { Modal } from '../../ui/Modal';
import ui from '../../ui/ui.module.css';
import { timeFrom } from '../insights/insightText';
import { GoalDetail, monthOf, percent, PlannerGoalDetail, StatusChip } from './GoalDetail';
import { GoalForm } from './GoalForm';
import { GOAL_ICONS, STATUS_TONES } from './goalText';
import styles from './Goals.module.css';
import { isOnTrack, useGoalPlans, type GoalRow } from './useGoalPlans';

/** What the card says to do next, in one line. */
function nextLine({ goal, plan, planner }: GoalRow, today: string) {
  if (planner) {
    return planner.gap <= 0
      ? 'On course, by your retirement planner'
      : `${formatAmount(planner.gap)} short, by your retirement planner`;
  }
  if (plan.status === 'reached') {
    return goal.kind === 'portfolio' ? 'Target reached' : 'Fully funded';
  }
  if (!goal.targetDate) {
    return plan.reachedBy
      ? `In ${timeFrom(monthsUntil(today, `${plan.reachedBy}-01`))} at ${formatAmount(plan.monthly)} a month`
      : 'Invest more each month to get there';
  }
  return plan.extraMonthly
    ? `Add ${formatAmount(plan.extraMonthly)} a month to stay on time`
    : `${formatAmount(plan.monthly)} a month keeps it on track`;
}

/** Saved goals, each funded from a share of real investments. */
export function GoalsSection({ onPlanner }: { onPlanner: () => void }) {
  const household = useSpendingHousehold();
  const today = localDate();
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Goal | null>(null);
  const goals = useGoalPlans();
  const open = goals.find(({ goal }) => goal.id === openId);
  const onTrack = goals.filter(isOnTrack);
  const edit = (goal: Goal) => {
    setEditing(goal);
    setOpenId(null);
  };
  const over = overAssigned(household.goals);
  const free = unassignedValue(household, today);

  return (
    <section aria-label="Goals" className={ui.card} id="goals">
      <div className={ui.cardHeader}>
        <div>
          <h2 style={{ fontSize: '1.2rem' }}>Goals</h2>
          <div className={ui.caption}>
            {goals.length === 0
              ? 'Save for what matters, from your real investments'
              : `${onTrack.length} of ${goals.length} on track · tap one for its plan`}
          </div>
        </div>
        <button className={ui.button} onClick={() => setAdding(true)} type="button">
          <Plus size={16} /> Add goal
        </button>
      </div>

      {goals.length === 0 ? (
        <EmptyState
          action={
            <button className={ui.quiet} onClick={() => setAdding(true)} type="button">
              Set your first goal
            </button>
          }
          icon={PiggyBank}
          title="No goals yet"
          text="A child's education, a house, retirement or an emergency fund. Set part of your investments aside, and see whether you're on track."
        />
      ) : (
        <ul className={styles.list}>
          {goals.map((row) => {
            const { goal, plan, planner } = row;
            const Icon = GOAL_ICONS[goal.kind];
            const tone = STATUS_TONES[plan.status];
            return (
              <li key={goal.id}>
                <button
                  className={styles.goalCard}
                  onClick={() => setOpenId(goal.id)}
                  type="button"
                >
                  <span className={styles.goalHead}>
                    <span aria-hidden="true" className={styles.goalIcon}>
                      <Icon size={18} />
                    </span>
                    <span className={styles.goalName}>
                      <strong>{goal.name}</strong>
                      <small>
                        {planner?.year
                          ? `In ${planner.year}`
                          : goal.targetDate
                            ? `By ${monthOf(goal.targetDate)}`
                            : plan.reachedBy
                              ? `Around ${formatShortMonthYear(plan.reachedBy)}`
                              : 'No date set'}
                        {goal.member ? ` · ${goal.member}` : ''}
                      </small>
                    </span>
                    <StatusChip status={plan.status} />
                  </span>
                  <span className={styles.goalAmounts}>
                    <strong>{formatAmount(planner ? plan.projected : plan.saved)}</strong>
                    <span>
                      {planner ? 'on course ' : ''}of {formatAmount(plan.needed)} ·{' '}
                      {percent(plan.progress)}
                    </span>
                  </span>
                  <span aria-hidden="true" className={styles.goalBar} data-tone={tone}>
                    <i style={{ width: `${Math.min(100, Math.round(plan.progress * 100))}%` }} />
                  </span>
                  <span className={styles.goalNext}>{nextLine(row, today)}</span>
                </button>
              </li>
            );
          })}
          <li>
            <button className={styles.addCard} onClick={() => setAdding(true)} type="button">
              <Plus aria-hidden="true" size={20} />
              Add a goal
            </button>
          </li>
        </ul>
      )}

      {over.length > 0 ? (
        <p className={styles.warning} role="alert">
          {household.holdings
            .filter((row) => over.includes(row.id))
            .map((row) => row.name)
            .join(', ')}{' '}
          {over.length === 1 ? 'is' : 'are'} set aside for more than its whole value across goals.
          Lower a share so progress isn't counted twice.
        </p>
      ) : null}
      {goals.length > 0 && free > 0 ? (
        <p className={ui.caption} style={{ margin: 0 }}>
          {formatAmount(free)} of your investments isn't set aside for any goal yet.
        </p>
      ) : null}

      {adding ? (
        <Modal fullScreenOnPhone onClose={() => setAdding(false)} title="Add a goal">
          <GoalForm onDone={() => setAdding(false)} />
        </Modal>
      ) : null}
      {editing ? (
        <Modal fullScreenOnPhone onClose={() => setEditing(null)} title={`Edit ${editing.name}`}>
          <GoalForm goal={editing} onDone={() => setEditing(null)} />
        </Modal>
      ) : null}
      {open && !editing ? (
        <Modal fullScreenOnPhone onClose={() => setOpenId(null)} title={open.goal.name} wide>
          {open.planner ? (
            <PlannerGoalDetail
              goal={open.goal}
              onEdit={() => edit(open.goal)}
              onPlanner={() => {
                setOpenId(null);
                onPlanner();
              }}
              plan={open.plan}
              planner={open.planner}
            />
          ) : (
            <GoalDetail goal={open.goal} onEdit={() => edit(open.goal)} />
          )}
        </Modal>
      ) : null}
    </section>
  );
}
