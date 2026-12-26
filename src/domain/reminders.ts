import type { TrackerData } from '../data/repository';
import { IRREGULAR } from '../schema/holdings';
import {
  addDays,
  addMonths,
  dayInMonth,
  lastDayOfMonth,
  nextMonth,
  previousMonth,
} from './calendar';
import { holdingValue, PAYOUT_MONTHS } from './holdings';
import { PREMIUM_MONTHS, premiumDue } from './insurance';
import { isLoanFailure } from './loan/types';
import { rebuildLoan } from './loan';
import { loanPayments } from './recurring';

export interface EmiDue {
  loanId: string;
  name: string;
  date: string;
  /** Day of the month. 0 means the last day. */
  day: number;
}

/** Each unpaid loan with a known EMI day: its schedule, first EMI date, or latest EMI paid. */
function emiDays(data: TrackerData, today: string) {
  const rows: Omit<EmiDue, 'date'>[] = [];
  for (const loan of data.loans) {
    const ledger = rebuildLoan(loan, loanPayments(data.expenses, loan.id), { asOf: today });
    if (isLoanFailure(ledger) || ledger.remaining <= 0) continue;
    const rule = data.recurringRules.find(
      (row) => row.kind === 'emi' && row.loanId === loan.id && !row.paused,
    );
    const paid = loanPayments(data.expenses, loan.id).filter(
      (row) => row.repaymentType !== 'part-payment',
    );
    const lastPaid = paid
      .map((row) => row.date)
      .sort()
      .at(-1);
    const known = loan.firstEmiDate ?? lastPaid;
    const day = rule?.day ?? (known ? Number(known.slice(-2)) : null);
    if (day !== null) rows.push({ loanId: loan.id, name: loan.type, day });
  }
  return rows;
}

/** Whether a loan's EMI for the month holding `date` is recorded. Part payments don't count. */
const emiPaid = (data: TrackerData, loanId: string, date: string) =>
  data.expenses.some(
    (row) =>
      row.loanId === loanId &&
      row.repaymentType !== 'part-payment' &&
      row.date.startsWith(date.slice(0, 7)),
  );

/** EMIs due today or tomorrow that haven't been paid yet this month. */
export function emiReminders(data: TrackerData, today: string) {
  const tomorrow = addDays(today, 1);
  return emiDays(data, today).flatMap((loan): EmiDue[] => {
    const dates = [today, tomorrow].map((date) => dayInMonth(date.slice(0, 7), loan.day));
    const date = dates.find((row) => row === today || row === tomorrow);
    if (!date) return [];
    return emiPaid(data, loan.loanId, date) ? [] : [{ ...loan, date }];
  });
}

/**
 * EMIs whose due date has passed with nothing recorded: last month's, and this month's on its
 * last day, so the month-end review catches one that was hidden or forgotten. Only from when
 * the loan's EMIs began and the household started tracking, `since` (YYYY-MM).
 */
export function missedEmis(data: TrackerData, today: string, since: string | null) {
  const month = today.slice(0, 7);
  const months = [previousMonth(month), ...(today === lastDayOfMonth(month) ? [month] : [])];
  return emiDays(data, today).flatMap((loan): EmiDue[] => {
    const record = data.loans.find((row) => row.id === loan.loanId);
    const began = record?.firstEmiDate ?? record?.date ?? '';
    return months.flatMap((key) => {
      const date = dayInMonth(key, loan.day);
      if (date >= today || date < began || (since !== null && key < since)) return [];
      return emiPaid(data, loan.loanId, date) ? [] : [{ ...loan, date }];
    });
  });
}

const escapeText = (text: string) => text.replace(/[\;,]/g, '\\$&').replace(/\n/g, '\\n');

const compactDate = (date: string) => date.replaceAll('-', '');

function monthlyRule(day: number) {
  if (day === 0) return 'BYMONTHDAY=-1';
  // Days 29 to 31 fall back to the last day of shorter months.
  return day > 28 ? `BYMONTHDAY=${day},-1;BYSETPOS=1` : `BYMONTHDAY=${day}`;
}

function calendarEvent(
  uid: string,
  title: string,
  start: string,
  /** How it repeats, or null for something that happens once. */
  repeat: { day: number; months?: number; until?: string | undefined } | null,
  stamp: string,
  /** The earlier of its two alarms. */
  early = { trigger: '-PT15H', label: 'Tomorrow' },
) {
  const alarm = (trigger: string, description: string) => [
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    `TRIGGER:${trigger}`,
    `DESCRIPTION:${escapeText(description)}`,
    'END:VALARM',
  ];
  return [
    'BEGIN:VEVENT',
    `UID:${uid}@finance-tracker`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compactDate(start)}`,
    ...(repeat
      ? [
          `RRULE:FREQ=MONTHLY;${repeat.months && repeat.months > 1 ? `INTERVAL=${repeat.months};` : ''}${monthlyRule(repeat.day)}${repeat.until ? `;UNTIL=${compactDate(repeat.until)}` : ''}`,
        ]
      : []),
    `SUMMARY:${escapeText(title)}`,
    // 9 AM the day before, or a week before, and 9 AM on the day.
    ...alarm(early.trigger, `${early.label}: ${title}`),
    ...alarm('PT9H', title),
    'END:VEVENT',
  ];
}

/** A calendar file, so the phone itself reminds people without any server seeing their dates. */
export function reminderCalendar(data: TrackerData, today: string) {
  const stamp = `${compactDate(today)}T000000Z`;
  const month = today.slice(0, 7);
  const firstDate = (day: number) => {
    const date = dayInMonth(month, day);
    return date >= today ? date : dayInMonth(nextMonth(month), day);
  };
  const events = emiDays(data, today).flatMap(({ loanId, name, day }) =>
    calendarEvent(`emi-${loanId}`, `${name} EMI due`, firstDate(day), { day }, stamp),
  );
  for (const holding of data.holdings) {
    // One already paid back has nothing left to mature.
    if (holding.kind !== 'investment' || holdingValue(holding, data, today) <= 0) continue;
    const { maturity, payout } = holding;
    if (maturity && maturity >= today) {
      events.push(
        ...calendarEvent(
          `matures-${holding.id}`,
          `${holding.name} matures`,
          maturity,
          null,
          stamp,
          {
            trigger: '-P6DT15H',
            label: 'In a week',
          },
        ),
      );
    }
    if (payout && payout.every !== IRREGULAR) {
      const months = PAYOUT_MONTHS[payout.every];
      const day = Number(payout.start.slice(-2));
      let next = payout.start;
      for (let index = 1; next < today; index++)
        next = addMonths(payout.start, index * months, day);
      if (maturity && next > maturity) continue;
      events.push(
        ...calendarEvent(
          `payout-${holding.id}`,
          `${holding.name} payout due`,
          next,
          { day, months, until: maturity },
          stamp,
        ),
      );
    }
  }
  for (const policy of data.policies) {
    const due = premiumDue(policy);
    const months = PREMIUM_MONTHS[policy.every];
    const { endsOn } = policy;
    const early = { trigger: '-P6DT15H', label: 'In a week' };
    if (due && months !== null) {
      const day = Number(due.slice(-2));
      let next = due;
      for (let index = 1; next < today; index++) next = addMonths(due, index * months, day);
      if (!endsOn || next < endsOn) {
        events.push(
          ...calendarEvent(
            `policy-${policy.id}`,
            `${policy.name} renewal due`,
            next,
            { day, months, until: endsOn && addDays(endsOn, -1) },
            stamp,
            early,
          ),
        );
      }
    }
    if (endsOn && endsOn >= today) {
      events.push(
        ...calendarEvent(
          `policy-end-${policy.id}`,
          `${policy.name} cover ends`,
          endsOn,
          null,
          stamp,
          early,
        ),
      );
    }
  }
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Finance Tracker//Reminders//EN',
    'CALSCALE:GREGORIAN',
    ...events,
    ...calendarEvent(
      'month-end',
      'Finance Tracker month-end review',
      lastDayOfMonth(month),
      { day: 0 },
      stamp,
    ),
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}
