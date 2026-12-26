import { daysInMonth, isValidDate } from '../calendar';

export type DateOrder = 'dmy' | 'mdy' | 'ymd';

// ---------------------------------------------------------------------------------------------
// Dates and amounts

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const fullYear = (year: number) => (year < 100 ? 2000 + year : year);

function build(year: number, month: number, day: number) {
  if (month < 1 || month > 12 || day < 1 || year < 1990 || year > 2100) return null;
  if (day > daysInMonth(year, month)) return null;
  const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidDate(date) ? date : null;
}

/** Numeric day-month parts of a date cell, for working out the order dates are written in. */
function numericParts(value: string): [number, number] | null {
  const match = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})\b/.exec(value.trim());
  return match ? [Number(match[1]), Number(match[2])] : null;
}

/**
 * Whether dates like 03/04/2026 are day first or month first: month first only if some date's
 * second part is over 12 and none's first part is. Indian banks write day first.
 */
export function detectDateOrder(values: string[]): DateOrder {
  let dayFirst = false;
  let monthFirst = false;
  for (const value of values) {
    if (/^\d{4}[/.\-]\d{1,2}[/.\-]\d{1,2}/.test(value.trim())) return 'ymd';
    const parts = numericParts(value);
    if (!parts) continue;
    if (parts[0] > 12) dayFirst = true;
    if (parts[1] > 12) monthFirst = true;
  }
  return monthFirst && !dayFirst ? 'mdy' : 'dmy';
}

/**
 * A date cell as YYYY-MM-DD: 05/11/2026, 5-11-26, 05.11.2026, 2026-11-05, 05-Nov-2026,
 * 05 Nov 26, Nov 5, 2026 or 5 November 2026, with or without a time after it.
 */
export function parseDate(input: string, order: DateOrder = 'dmy'): string | null {
  const value = input.trim().replace(/\s+/g, ' ');
  if (!value) return null;
  let match = /^(\d{4})[/.\-](\d{1,2})[/.\-](\d{1,2})\b/.exec(value);
  if (match) return build(Number(match[1]), Number(match[2]), Number(match[3]));
  match = /^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})\b/.exec(value);
  if (match) {
    const first = Number(match[1]);
    const second = Number(match[2]);
    const year = fullYear(Number(match[3]));
    return order === 'mdy' ? build(year, first, second) : build(year, second, first);
  }
  match = /^(\d{1,2})[\s/.\-]?([A-Za-z]{3,9})[\s/.\-,]*(\d{2}|\d{4})\b/.exec(value);
  if (match) {
    const month =
      MONTHS[(match[2] ?? '').toLowerCase().slice(0, 4)] ??
      MONTHS[(match[2] ?? '').toLowerCase().slice(0, 3)];
    return month ? build(fullYear(Number(match[3])), month, Number(match[1])) : null;
  }
  match = /^([A-Za-z]{3,9})[\s.\-]+(\d{1,2}),?[\s.\-]+(\d{2}|\d{4})\b/.exec(value);
  if (match) {
    const month = MONTHS[(match[1] ?? '').toLowerCase().slice(0, 3)];
    return month ? build(fullYear(Number(match[3])), month, Number(match[2])) : null;
  }
  return null;
}
