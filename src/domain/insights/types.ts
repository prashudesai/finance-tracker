import type { Tip } from '../portfolioMix';

/**
 * Patterns worth telling someone about, worked out from their records alone. Nothing here
 * leaves the device, and every figure can be traced back to records (see each insight's
 * fields). Wording lives with the screen, so amounts follow "hide amounts".
 */

export type InsightTone = 'good' | 'neutral' | 'watch';

interface Base {
  id: string;
  tone: InsightTone;
  /** Higher shows first. */
  score: number;
  /** Shown every day, ahead of the daily draw. */
  daily?: boolean;
}

export type Insight = Base &
  (
    | { kind: 'milestone'; milestone: number; netWorth: number }
    | { kind: 'quiet'; days: number; lastDate: string }
    | { kind: 'dueSoon'; name: string; amount: number; date: string }
    | { kind: 'category'; category: string; month: string; amount: number; usual: number }
    | {
        kind: 'savings';
        month: string;
        rate: number;
        income: number;
        expenses: number;
        averageRate: number | null;
        best: boolean;
      }
    | { kind: 'emiLoad'; share: number; emi: number; income: number }
    | {
        kind: 'prepay';
        loanId: string;
        loan: string;
        rate: number;
        extra: number;
        interestSaved: number;
        emisSaved: number;
      }
    | { kind: 'netWorthChange'; month: string; change: number; netWorth: number }
    | { kind: 'allocation'; share: number; earlier: number; since: string }
    | { kind: 'commitments'; total: number; count: number; emis: number }
    | { kind: 'invested'; month: string; amount: number }
    | { kind: 'principal'; month: string; amount: number }
    | { kind: 'pmsGain'; month: string; change: number }
    | { kind: 'weekend'; share: number; spent: number; days: number }
    | {
        kind: 'goalBehind';
        goalId: string;
        name: string;
        extra: number;
        needed: number;
        projected: number;
        date: string;
      }
    | { kind: 'goalReached'; goalId: string; name: string; saved: number; needed: number }
    | {
        kind: 'incomeMix';
        salaryShare: number;
        salary: number;
        other: number;
        months: number;
        topOther: string | null;
      }
    | { kind: 'salaryRaise'; month: string; from: number; to: number; change: number }
    | {
        kind: 'incomeYoY';
        change: number;
        thisYear: number;
        lastYear: number;
        from: string;
        to: string;
      }
    | { kind: 'topEarner'; member: string; share: number; total: number; members: number }
    | {
        kind: 'incomeSteadiness';
        verdict: 'steady' | 'fairly steady' | 'varies a lot';
        spread: number;
        best: number;
        worst: number;
        worstMonth: string;
        months: number;
      }
    | {
        kind: 'per100';
        spending: number;
        emis: number;
        invested: number;
        left: number;
        income: number;
      }
    | {
        kind: 'goalEta';
        goalId: string;
        name: string;
        measure: 'netWorth' | 'investments';
        current: number;
        target: number;
        /** Month it's reached at the current pace, or null if it never is. */
        reachedBy: string | null;
        months: number | null;
        income: number;
        expenses: number;
        /** Savings contributions a month on average, as on the dashboard. */
        invested: number;
        /** Left after spending each month, beyond what's invested. */
        leftover: number;
        /** When it's reached if the leftover were invested too, or null. */
        fasterBy: string | null;
        principal: number;
        expectedReturn: number;
        basedOn: number;
        /** The first month with income or spending recorded. */
        since: string;
      }
    | { kind: 'cushion'; balance: number; monthly: number; months: number; asOf: string }
    | {
        kind: 'subscriptions';
        count: number;
        yearly: number;
        monthly: number;
        biggest: string;
        biggestYearly: number;
      }
    | { kind: 'staleValues'; count: number; oldest: string; names: string[] }
    | {
        kind: 'savingsRange';
        best: { month: string; rate: number };
        worst: { month: string; rate: number };
        months: number;
      }
    | {
        kind: 'memberSpend';
        month: string;
        total: number;
        rows: { member: string; amount: number }[];
      }
    | {
        kind: 'ppfRoom';
        room: number;
        contributed: number;
        accounts: number;
        monthsLeft: number;
        perMonth: number;
      }
    | { kind: 'streak'; months: number; since: string; threshold: number; latest: number }
    | { kind: 'debtFree'; date: string; months: number; loans: number; remaining: number }
    | { kind: 'dailyPace'; perDay: number; before: number; change: number; days: number }
    | { kind: 'noSpendDays'; month: string; days: number; ofDays: number }
    | {
        kind: 'leftoverToRetirement';
        perMonth: number;
        months: number;
        value: number;
        retireDate: string;
        growth: number;
      }
    | {
        kind: 'mixTip';
        tip: Tip;
        /** Shares of everything held, and the guide's share in the market. */
        equity: number;
        gold: number;
        steady: number;
        guide: number;
      }
    | {
        kind: 'biggest';
        month: string;
        category: string;
        amount: number;
        date: string;
        note: string;
      }
  );
