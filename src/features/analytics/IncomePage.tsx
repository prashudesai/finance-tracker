import { useState } from 'react';
import { financialYearsWithData } from '../../domain/analytics';
import { incomeYear } from '../../domain/income';
import { financialYearLabel, financialYearStart } from '../../domain/calendar';
import { useSpendingView } from '../../store/tracker';
import { localDate } from '../../ui/format';
import ui from '../../ui/ui.module.css';
import { IncomeSection } from './IncomeSection';

/** Planning › Income: where money comes from, how it's changing, and where it goes. */
export function IncomePage() {
  const data = useSpendingView();
  const today = localDate();
  const thisYear = financialYearStart(today);
  const first = incomeYear(data, today);
  const [picked, setPicked] = useState<number | null>(null);
  const year = picked ?? first;
  return (
    <div className={ui.page}>
      <div className={ui.split}>
        <span className={ui.caption}>
          {picked === null && first < thisYear
            ? `${financialYearLabel(thisYear)} shows here once it has a full month of income.`
            : ''}
        </span>
        <label className={`${ui.caption} ${ui.inlineSort}`}>
          Financial year
          <select
            className={ui.fieldSelect}
            onChange={(event) => setPicked(Number(event.target.value))}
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
      <IncomeSection year={year} />
    </div>
  );
}
