import { reminderCalendar } from '../../domain/reminders';
import { useTracker } from '../../store/tracker';
import { downloadText } from '../../ui/download';
import { localDate } from '../../ui/format';
import ui from '../../ui/ui.module.css';

export function Reminders() {
  const data = useTracker((state) => state.data);
  return (
    <div className={ui.metric}>
      <strong>Calendar reminders</strong>
      <p className={ui.caption}>
        Add EMI dates, scheduled payouts, maturity dates, insurance renewals and the month-end
        review to your phone's calendar. It reminds you the day before and on the day, or a week
        before something matures or renews, even with the app closed. Loan, investment and policy
        names go to your calendar, not your amounts. Add them again after a new loan, deposit or
        policy.
      </p>
      <button
        className={ui.quiet}
        onClick={() =>
          downloadText(
            'finance-reminders.ics',
            reminderCalendar(data, localDate()),
            'text/calendar',
          )
        }
        type="button"
      >
        Add to my calendar
      </button>
    </div>
  );
}
