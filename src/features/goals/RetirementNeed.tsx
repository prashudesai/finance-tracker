import { REALISTIC, type RetirementInputs, type retirementNeed } from '../../domain/retirement';
import { formatAmount } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import styles from './Goals.module.css';

/** What retiring takes at sober, long-run rates, next to what the plan is on course for. */
export function RetirementNeed({
  need,
  inputs,
  each,
  fundAtRetirement,
  rosier,
  onUseRates,
}: {
  need: ReturnType<typeof retirementNeed>;
  inputs: RetirementInputs;
  /** Whether each investment has its own rate after retiring. */
  each: boolean;
  fundAtRetirement: number | null;
  /** The plan's own rates are more hopeful than these. */
  rosier: boolean;
  onUseRates: () => void;
}) {
  const { monthlyContribution, retireAge, untilAge } = inputs;
  const now = `You've invested ${formatAmount(monthlyContribution)} a month on average over the last 12 months.`;
  return (
    <section aria-label="What you'll need" className={styles.need}>
      <div className={ui.split}>
        <strong>What you'll need, realistically</strong>
        <span className={ui.chip}>
          {need.rates.inflation}% inflation ·{' '}
          {each
            ? `${need.rates.growthBefore}% growth before retiring, then your rates`
            : need.rates.growthBefore === need.rates.growthAfter
              ? `${need.rates.growthBefore}% growth`
              : `${need.rates.growthBefore}% growth before retiring, ${need.rates.growthAfter}% after`}
        </span>
      </div>
      <div
        aria-hidden="true"
        className={styles.needMeter}
        data-tone={need.gap > 0 ? 'watch' : 'good'}
      >
        <i
          style={{
            width: `${Math.min(100, need.needed > 0 ? (need.onCourse / need.needed) * 100 : 100)}%`,
          }}
        />
      </div>
      <div className={styles.needFigures}>
        <div>
          <span className={ui.caption}>Needed at {retireAge}</span>
          <strong>{formatAmount(need.needed)}</strong>
          <small>
            About {Math.round(need.yearsOfSpending)} years of spending then, to last until{' '}
            {untilAge}
          </small>
        </div>
        <div>
          <span className={ui.caption}>On course for</span>
          <strong>{formatAmount(need.onCourse)}</strong>
          <small>
            {need.gap > 0
              ? `${formatAmount(need.gap)} short`
              : `${formatAmount(need.onCourse - need.needed)} to spare`}
            {fundAtRetirement !== null && need.onCourse !== fundAtRetirement
              ? `. Your plan's ${inputs.growthBefore}% growth gives ${formatAmount(fundAtRetirement)}`
              : ''}
          </small>
        </div>
      </div>
      <p className={ui.caption} style={{ margin: 0 }}>
        {need.monthlyInvesting === null
          ? `To keep spending ${formatAmount(inputs.monthlyExpense)} a month in today's rupees, the fund has to last ${untilAge - retireAge} years.`
          : need.gap > 0
            ? `Invest about ${formatAmount(need.monthlyInvesting)} a month from now, rising ${inputs.stepUp}% a year, to retire at ${retireAge} on today's ${formatAmount(inputs.monthlyExpense)} a month. ${now}`
            : need.monthlyInvesting === 0
              ? `Your fund today gets there on its own, even without investing more. ${now}`
              : `Your current ${formatAmount(monthlyContribution)} a month, rising ${inputs.stepUp}% a year, gets there. About ${formatAmount(need.monthlyInvesting)} a month would be enough.`}
      </p>
      {rosier ? (
        <p className={ui.caption} style={{ margin: 0 }}>
          Your assumptions above are more hopeful than {REALISTIC.inflation}% inflation and{' '}
          {REALISTIC.growthBefore}% growth.{' '}
          <button className={styles.reset} onClick={onUseRates} type="button">
            Use these rates
          </button>
        </p>
      ) : null}
    </section>
  );
}
