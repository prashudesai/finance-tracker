import { useState } from 'react';
import type { planRetirement } from '../../domain/retirement';
import { LineChart } from '../../ui/charts';
import { formatAmount } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import { useIsPhone } from '../../ui/useIsPhone';
import { useMedia } from '../../ui/useMedia';
import styles from './Goals.module.css';

/** The fund by age, and spending after retiring. Tapping either picks an age to read. */
export function RetirementCharts({
  plan,
  inflation,
  ageAt,
  monthLabel,
}: {
  plan: ReturnType<typeof planRetirement> | null;
  inflation: number;
  ageAt: (months: number) => number;
  monthLabel: (months: number) => string;
}) {
  const phone = useIsPhone();
  // Wide enough for the two charts side by side, each drawn in its narrower form.
  const paired = useMedia('(min-width: 1000px)');
  const [picked, setPicked] = useState<number | null>(null);
  const [chart, setChart] = useState<'fund' | 'spending'>('fund');
  const [spendPicked, setSpendPicked] = useState(0);
  /**
   * The plan by year of age: the fund at the end of each, and, once retired, that year's
   * spending against what the fund makes, both at a yearly rate so a part year doesn't dip.
   */
  const ages: {
    age: number;
    fund: number;
    retired: boolean;
    spending: number;
    earned: number;
  }[] = [];
  if (plan) {
    let retiredMonths = 0;
    plan.monthly.forEach((month, index) => {
      const at = ageAt(index);
      let row = ages.at(-1);
      if (!row || row.age !== at) {
        retiredMonths = 0;
        row = { age: at, fund: 0, retired: false, spending: 0, earned: 0 };
        ages.push(row);
      }
      row.fund = month.fund;
      if (index >= plan.monthsToRetire) {
        retiredMonths += 1;
        row.retired = true;
        // Kept as a running yearly rate over the retired months so far.
        row.spending =
          (row.spending * (retiredMonths - 1)) / retiredMonths +
          (month.expense * 12) / retiredMonths;
        row.earned =
          (row.earned * (retiredMonths - 1)) / retiredMonths + (month.earned * 12) / retiredMonths;
      }
    });
  }
  const retireAgeIndex = ages.findIndex((row) => row.retired);
  const retiredAges = ages.filter((row) => row.retired);
  // The age picked on the spending chart, from the first year retired.
  const spendIndex = Math.min(spendPicked, retiredAges.length - 1);
  const spendRow = retiredAges[spendIndex];
  // The first year spending passes what the fund makes, when it starts to shrink.
  const shrinksFrom = retiredAges.find((row) => row.spending > row.earned);
  const shown = ages[picked ?? retireAgeIndex];

  return (
    <>
      {plan && retiredAges.length > 1 ? (
        <div aria-label="Chart" className={styles.chartTabs} role="group">
          {(
            [
              ['fund', 'Fund by age'],
              ['spending', 'Spending after retiring'],
            ] as const
          ).map(([key, label]) => (
            <button
              aria-pressed={chart === key}
              className={styles.chartTab}
              key={key}
              onClick={() => setChart(key)}
              type="button"
            >
              {label}
            </button>
          ))}
        </div>
      ) : null}
      <div className={styles.retireCharts}>
        {plan && ages.length > 1 && (chart === 'fund' || retiredAges.length <= 1) ? (
          <div className={styles.retireChart}>
            <LineChart
              fromZero
              narrow={phone || paired}
              onPick={setPicked}
              picked={picked ?? retireAgeIndex}
              plain
              series={[
                {
                  name: 'Fund value',
                  points: ages.map((row) => ({ label: String(row.age), value: row.fund })),
                },
              ]}
              title="Your fund at the end of each year of age"
            />
            <p className={styles.milestoneNote}>
              <span aria-hidden="true">┃</span> The line marks retirement in{' '}
              {monthLabel(plan.monthsToRetire)}, at {ageAt(plan.monthsToRetire)}, with{' '}
              {formatAmount(plan.fundAtRetirement)}.
            </p>
            {shown ? (
              <p aria-live="polite" className={ui.caption} style={{ margin: 0 }}>
                <strong>
                  Age {shown.age}
                  {shown.retired ? ', retired' : ''}
                </strong>
                : {formatAmount(shown.fund)} at the end of the year
                {shown.retired
                  ? `, spending ${formatAmount(shown.spending)} a year while the fund makes ${formatAmount(shown.earned)}`
                  : ''}
                . Tap the chart to see another age.
              </p>
            ) : null}
          </div>
        ) : null}

        {plan && retiredAges.length > 1 && chart === 'spending' ? (
          <div className={styles.retireChart}>
            <LineChart
              fromZero
              narrow={phone || paired}
              onPick={setSpendPicked}
              picked={spendIndex}
              plain
              series={[
                {
                  name: 'Spending a year',
                  color: 'var(--series-expense)',
                  points: retiredAges.map((row) => ({
                    label: String(row.age),
                    value: row.spending,
                  })),
                },
              ]}
              title="Yearly spending after you retire, by age"
            />
            <p className={ui.caption} style={{ margin: 0 }}>
              Rising {inflation}% a year with prices: {formatAmount(retiredAges[0]?.spending ?? 0)}{' '}
              a year at {retiredAges[0]?.age}, and {formatAmount(retiredAges.at(-1)?.spending ?? 0)}{' '}
              by {retiredAges.at(-1)?.age}.
              {shrinksFrom
                ? ` From ${shrinksFrom.age}, that's more than the fund makes, so it starts to shrink.`
                : ' The fund makes more than this every year, so it keeps growing.'}
            </p>
            {spendRow ? (
              <p aria-live="polite" className={ui.caption} style={{ margin: 0 }}>
                <strong>Age {spendRow.age}</strong>: spending {formatAmount(spendRow.spending)} a
                year, about {formatAmount(spendRow.spending / 12)} a month. Tap the chart to see
                another age.
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </>
  );
}
