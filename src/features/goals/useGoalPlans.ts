import { useMemo } from 'react';
import {
  goalDate,
  goalPlan,
  planByPlanner,
  plannerGoalId,
  type GoalPlan,
} from '../../domain/goals';
import type { Goal } from '../../schema/records';
import { useSpendingHousehold, useView } from '../../store/tracker';
import { localDate } from '../../ui/format';
import { useRetirementSummary, type RetirementSummary } from './useRetirementSummary';

export interface GoalRow {
  goal: Goal;
  plan: GoalPlan;
  /** The retirement planner's answer, when it speaks for this goal instead of its own target. */
  planner: RetirementSummary | null;
}

/** The goals in view with where each stands, soonest first, the same on every screen. */
export function useGoalPlans(): GoalRow[] {
  const { goals } = useView();
  const household = useSpendingHousehold();
  const retirement = useRetirementSummary();
  const today = localDate();
  return useMemo(() => {
    const led = retirement ? plannerGoalId(household) : null;
    return goals
      .map((goal): GoalRow => {
        const plan = goalPlan(goal, household, today);
        return goal.id === led && retirement
          ? { goal, plan: planByPlanner(plan, retirement), planner: retirement }
          : { goal, plan, planner: null };
      })
      .sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
  }, [goals, household, retirement, today]);
}

const dateOf = ({ goal, plan }: GoalRow) => goalDate(goal, plan) ?? '9999';

export const isOnTrack = ({ plan }: Pick<GoalRow, 'plan'>) =>
  plan.status === 'onTrack' || plan.status === 'reached';
