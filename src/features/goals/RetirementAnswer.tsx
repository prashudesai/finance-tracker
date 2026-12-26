import { PiggyBank, CalendarClock, Wallet } from 'lucide-react';
import type { planRetirement, retirementFixes, RetirementInputs } from '../../domain/retirement';
import { formatAmount, formatShortMonthYear } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import styles from './Goals.module.css';

/** Life in three stretches: working, retired on the fund, and any years it doesn't cover. */
function Timeline({
  age,
  retireAge,
  endAge,
  untilAge,
}: {
  age: number;
  retireAge: number;
  endAge: number;
  untilAge: number;
}) {
  const span = Math.max(1, untilAge - age);
  const share = (years: number) => `${(Math.max(0, years) / span) * 100}%`;
  const funded = Math.min(endAge, untilAge) - retireAge;
  const short = untilAge - Math.max(endAge, retireAge);
  return (
    <div className={styles.timeline}>
      <div aria-hidden="true" className={styles.timelineBar}>
        <span className={styles.working} style={{ width: share(retireAge - age) }} />
        <span className={styles.funded} style={{ width: share(funded) }} />
        {short > 0 ? <span className={styles.short} style={{ width: share(short) }} /> : null}
      </div>
      <ul className={styles.timelineKey}>
        <li>
          <i className={styles.working} /> Working, {age} to {retireAge}
        </li>
        <li>
          <i className={styles.funded} /> Retired on your fund
          {short > 0 ? `, to ${endAge}` : `, past ${untilAge}`}
        </li>
        {short > 0 ? (
          <li>
            <i className={styles.short} /> Not covered, {endAge} to {untilAge}
          </li>
        ) : null}
      </ul>
    </div>
  );
}

/** Whether the money lasts, why, and what would make it last if it doesn't. */
export function RetirementAnswer({
  plan,
  fixes,
  inputs,
  each,
  retireOn,
  ageAt,
  monthLabel,
  turns,
}: {
  plan: ReturnType<typeof planRetirement> | null;
  fixes: ReturnType<typeof retirementFixes> | null;
  inputs: RetirementInputs;
  each: boolean;
  retireOn: string;
  ageAt: (months: number) => number;
  monthLabel: (months: number) => string;
  /** The month someone turns an age. */
  turns: (years: number) => string;
}) {
  const { age, retireAge, untilAge } = inputs;
  return (
    <>
      {plan ? (
        <div className={styles.journey} data-tone={plan.runsOutMonth === null ? 'good' : 'watch'}>
          <div className={styles.verdict}>
            <span>{plan.runsOutMonth === null ? 'Your money lasts' : 'Your money runs out'}</span>
            <strong>
              {plan.runsOutMonth === null ? `Past ${untilAge}` : `At ${ageAt(plan.runsOutMonth)}`}
            </strong>
          </div>
          {Number.isFinite(age) && Number.isFinite(retireAge) && untilAge > age ? (
            <Timeline
              age={age}
              endAge={plan.runsOutMonth === null ? untilAge : ageAt(plan.runsOutMonth)}
              retireAge={retireAge}
              untilAge={untilAge}
            />
          ) : null}
          <dl className={styles.journeyFacts}>
            <div>
              <dt>Fund at {retireAge}</dt>
              <dd>{formatAmount(plan.fundAtRetirement)}</dd>
            </div>
            <div>
              <dt>Spending then</dt>
              <dd>{formatAmount(plan.monthlyAtRetirement)} a month</dd>
            </div>
            <div>
              <dt>Retiring</dt>
              <dd>{formatShortMonthYear(retireOn.slice(0, 7))}</dd>
            </div>
          </dl>
        </div>
      ) : null}
      {plan ? (
        <p className={styles.journeyNote}>
          {plan.runsOutMonth === null
            ? `Your money lasts past ${untilAge}, with ${formatAmount(plan.leftOver)} left.`
            : `Your money runs out in ${monthLabel(plan.runsOutMonth)}, at ${ageAt(plan.runsOutMonth)}, ${Math.max(0, untilAge - ageAt(plan.runsOutMonth))} year${untilAge - ageAt(plan.runsOutMonth) === 1 ? '' : 's'} short of ${untilAge}.`}
          <small className={styles.sooner}>
            {formatAmount(inputs.monthlyExpense)} a month today, rising {inputs.inflation}% a year,
            is {formatAmount(plan.monthlyAtRetirement)} a month by {retireAge}.
            {each && plan.payoutAtRetirement > 0
              ? ` Payouts cover ${formatAmount(plan.payoutAtRetirement)} of it, so ${
                  plan.payoutAtRetirement >= plan.monthlyAtRetirement
                    ? 'nothing needs selling at first'
                    : `${formatAmount(plan.monthlyAtRetirement - plan.payoutAtRetirement)} a month comes from selling`
                }.`
              : ''}
          </small>
        </p>
      ) : null}
      {fixes ? (
        <div>
          <h3 className={ui.label}>To make it last until {untilAge}</h3>
          <ul className={styles.options}>
            {fixes.extraMonthly !== null ? (
              <li>
                <PiggyBank aria-hidden="true" size={18} />
                <span>
                  Invest <strong>{formatAmount(fixes.extraMonthly)}</strong> more a month until you
                  retire
                </span>
              </li>
            ) : null}
            {fixes.retireAt !== null ? (
              <li>
                <CalendarClock aria-hidden="true" size={18} />
                <span>
                  Or retire at <strong>{fixes.retireAt}</strong>, in {turns(fixes.retireAt)}
                </span>
              </li>
            ) : null}
            {fixes.affordableMonthly !== null ? (
              <li>
                <Wallet aria-hidden="true" size={18} />
                <span>
                  Or plan to spend <strong>{formatAmount(fixes.affordableMonthly)}</strong> a month
                  in today's rupees
                </span>
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </>
  );
}
