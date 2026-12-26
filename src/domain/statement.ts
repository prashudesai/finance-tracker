import { lastDayOfMonth, nextMonth, roundMoney } from './calendar';
import { parseAmount, type Direction } from './statement/amounts';
import { type ColumnMap, columnsOf, findHeader, key } from './statement/columns';
import { type DateOrder, detectDateOrder, parseDate } from './statement/dates';

/**
 * Reading a bank statement into money in and money out, from rows of text cells: a CSV file's
 * rows, or a PDF's lines split into columns. Nothing is guessed silently: every row that can't
 * be read is kept as a problem with its line number, and the running balance, where the
 * statement has one, is checked against every amount.
 */

export interface StatementLine {
  /** Row number in the file, counting from 1, for pointing at problems. */
  line: number;
  date: string;
  description: string;
  amount: number;
  direction: Direction;
  balance?: number;
  reference?: string;
}

export interface StatementProblem {
  line: number;
  text: string;
  reason: string;
}

export interface BalanceCheck {
  /** Lines whose balance could be compared with the one before. */
  checked: number;
  /** Lines where the balance doesn't follow from the amount. */
  mismatches: number[];
}

export interface ParsedStatement {
  lines: StatementLine[];
  problems: StatementProblem[];
  columns: ColumnMap;
  headers: string[];
  dateOrder: DateOrder;
  balance: BalanceCheck | null;
  from: string | null;
  to: string | null;
}

/** Statements longer than this are better split by month or year. */
export const MAX_LINES = 5000;

// ---------------------------------------------------------------------------------------------
// CSV

/** Finds the delimiter used most in the first lines, outside quotes. */
function detectDelimiter(text: string) {
  const sample = text.split(/\r?\n/).slice(0, 40).join('\n');
  const candidates = [',', ';', '\t', '|'];
  let best = ',';
  let bestCount = 0;
  for (const delimiter of candidates) {
    let count = 0;
    let quoted = false;
    for (const char of sample) {
      if (char === '"') quoted = !quoted;
      else if (!quoted && char === delimiter) count += 1;
    }
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Splits CSV text into rows of cells: quoted cells, doubled quotes inside them, line breaks
 * inside quotes, Windows line endings and a leading byte order mark.
 */
export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, '');
  const delimiter = detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          cell += '"';
          index += 1;
        } else quoted = false;
      } else cell += char;
      continue;
    }
    if (char === '"' && cell.trim() === '') {
      cell = '';
      quoted = true;
    } else if (char === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(cell.trim());
      rows.push(row);
      row = [];
      cell = '';
    } else cell += char;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell.trim());
    rows.push(row);
  }
  return rows;
}

/** Dr or Cr, debit or credit, written in its own column. */
function directionWord(value: string): Direction | null {
  const word = key(value);
  if (['cr', 'credit', 'c', 'deposit', 'in'].includes(word)) return 'in';
  if (['dr', 'debit', 'd', 'withdrawal', 'out'].includes(word)) return 'out';
  return null;
}

// ---------------------------------------------------------------------------------------------
// Rows to lines

const SUMMARY_ROW =
  /opening balance|closing balance|^total|grand total|balance b\/?f|balance c\/?f|carried forward|brought forward/i;

const cellAt = (row: string[], index: number | undefined) =>
  index === undefined ? '' : (row[index] ?? '').trim();

/**
 * Reads statement rows into lines. A credit card statement, `card`, is read the same way, with
 * an unmarked amount taken as a purchase rather than money in. Rows above the header are the
 * bank's preamble and are passed over; a row with only text continues the line above's description, as long
 * narrations wrap; summary rows such as the opening balance are passed over; anything else
 * that can't be read becomes a problem with its line number.
 */
export function readStatement(
  rows: string[][],
  { card = false }: { card?: boolean } = {},
): ParsedStatement | { error: string } {
  const header = findHeader(rows);
  if (!header) {
    return {
      error: card
        ? "This doesn't look like a credit card statement: no row names a date, a description and the amount. Download the statement again as PDF or CSV from the card's website or app, not the summary page."
        : "This doesn't look like a bank statement: no row names a date, a description and the amounts. Download the statement again as CSV or PDF from net banking, not a summary or a passbook image.",
    };
  }
  const { columns, index: headerIndex } = header;
  const body = rows.slice(headerIndex + 1);
  const order = detectDateOrder(body.map((row) => cellAt(row, columns.date)));
  const lines: StatementLine[] = [];
  const problems: StatementProblem[] = [];

  body.forEach((row, offset) => {
    const line = headerIndex + offset + 2;
    const text = row.filter(Boolean).join(' · ');
    if (!text) return;
    // A repeated header, as on each page of a PDF.
    if (columnsOf(row)) return;
    const dateCell = cellAt(row, columns.date);
    const description = cellAt(row, columns.description).replace(/\s+/g, ' ');
    const date = parseDate(dateCell, order);
    const amounts = [columns.debit, columns.credit, columns.amount]
      .map((index) => cellAt(row, index))
      .filter(Boolean);

    if (!date) {
      if (SUMMARY_ROW.test(text)) return;
      const previous = lines.at(-1);
      if (!dateCell && amounts.length === 0 && description && previous) {
        previous.description = `${previous.description} ${description}`.trim();
        return;
      }
      if (amounts.length === 0) return;
      problems.push({
        line,
        text,
        reason: dateCell ? `The date "${dateCell}" couldn't be read.` : 'There is no date.',
      });
      return;
    }
    if (SUMMARY_ROW.test(description)) return;

    let amount: number | null = null;
    let direction: Direction | null = null;
    if (columns.debit !== undefined && columns.credit !== undefined) {
      const debit = parseAmount(cellAt(row, columns.debit));
      const credit = parseAmount(cellAt(row, columns.credit));
      const debitCell = cellAt(row, columns.debit);
      const creditCell = cellAt(row, columns.credit);
      if (debitCell && !debit && !/^[-–—0.]+$/.test(debitCell)) {
        problems.push({ line, text, reason: `The withdrawal "${debitCell}" isn't an amount.` });
        return;
      }
      if (creditCell && !credit && !/^[-–—0.]+$/.test(creditCell)) {
        problems.push({ line, text, reason: `The deposit "${creditCell}" isn't an amount.` });
        return;
      }
      const out = debit && debit.value > 0 ? debit.value : 0;
      const into = credit && credit.value > 0 ? credit.value : 0;
      if (out > 0 && into > 0) {
        problems.push({ line, text, reason: 'It has both a withdrawal and a deposit.' });
        return;
      }
      if (out > 0) {
        amount = out;
        direction = 'out';
      }
      if (into > 0) {
        amount = into;
        direction = 'in';
      }
    } else if (columns.amount !== undefined) {
      const amountCell = cellAt(row, columns.amount);
      const parsed = parseAmount(amountCell);
      if (amountCell && !parsed) {
        problems.push({ line, text, reason: `The amount "${amountCell}" isn't an amount.` });
        return;
      }
      if (parsed && parsed.value > 0) {
        amount = parsed.value;
        direction =
          directionWord(cellAt(row, columns.direction)) ??
          parsed.hint ??
          // A card statement lists purchases plainly and marks payments and refunds Cr.
          (columns.direction === undefined ? (card ? 'out' : 'in') : null);
        if (!direction) {
          problems.push({
            line,
            text,
            reason: `"${cellAt(row, columns.direction)}" doesn't say whether money came in or went out.`,
          });
          return;
        }
      }
    }
    if (amount === null || direction === null) {
      problems.push({ line, text, reason: 'There is no amount.' });
      return;
    }
    const balance = parseAmount(cellAt(row, columns.balance));
    const reference = cellAt(row, columns.reference);
    lines.push({
      line,
      date,
      description: description || '(no description)',
      amount,
      direction,
      ...(balance ? { balance: balance.hint === 'out' ? -balance.value : balance.value } : {}),
      ...(reference ? { reference } : {}),
    });
  });

  if (lines.length > MAX_LINES) {
    return {
      error: `This statement has ${lines.length} transactions. Import up to ${MAX_LINES} at a time: download a shorter period.`,
    };
  }

  const balance = checkBalances(lines);
  const sorted = [...lines].sort((a, b) => a.date.localeCompare(b.date) || a.line - b.line);
  return {
    lines: sorted,
    problems,
    columns,
    headers: rows[headerIndex] ?? [],
    dateOrder: order,
    balance,
    from: sorted[0]?.date ?? null,
    to: sorted.at(-1)?.date ?? null,
  };
}

/**
 * Each balance should be the one before it plus what came in or less what went out. Statements
 * run oldest or newest first, so both are tried and the closer kept.
 */
export function checkBalances(lines: StatementLine[]): BalanceCheck | null {
  const withBalance = lines.filter((row) => row.balance !== undefined);
  if (withBalance.length < 2 || withBalance.length < lines.length * 0.9) return null;
  const run = (list: StatementLine[]) => {
    const mismatches: number[] = [];
    for (let index = 1; index < list.length; index++) {
      const before = list[index - 1]?.balance;
      const row = list[index];
      if (before === undefined || !row || row.balance === undefined) continue;
      const expected = before + (row.direction === 'in' ? row.amount : -row.amount);
      if (Math.abs(expected - row.balance) > 0.5) mismatches.push(row.line);
    }
    return mismatches;
  };
  const forward = run(lines);
  const backward = run([...lines].reverse());
  return {
    checked: lines.length - 1,
    mismatches: backward.length < forward.length ? backward : forward,
  };
}

// ---------------------------------------------------------------------------------------------
// Month balances

export interface MonthOpening {
  month: string;
  startBalance: number;
}

/**
 * The bank balance at the start of each month, from a statement whose running balance agrees
 * with every amount. A month counts only when the statement shows what the balance was before
 * it: it has an earlier line, or begins on the 1st. A statement ending on a month's last day
 * opens the next month too, once that day is over.
 */
export function monthOpenings(parsed: ParsedStatement, today: string): MonthOpening[] {
  if (!parsed.balance || parsed.balance.mismatches.length > 0) return [];
  // Back to the order in the file, then oldest first, so one day's lines keep their order.
  const file = [...parsed.lines].sort((a, b) => a.line - b.line);
  const newestFirst = (file[0]?.date ?? '') > (file.at(-1)?.date ?? '');
  const rows = newestFirst ? file.reverse() : file;
  if (rows.some((row) => row.balance === undefined)) return [];
  const openings: MonthOpening[] = [];
  rows.forEach((row, index) => {
    const before = rows[index - 1];
    const month = row.date.slice(0, 7);
    if (before ? before.date.slice(0, 7) === month : !row.date.endsWith('-01')) return;
    const start =
      before?.balance ?? (row.balance ?? 0) + (row.direction === 'in' ? -row.amount : row.amount);
    // A month with no lines opened with the same balance as the one after it.
    let empty = before ? nextMonth(before.date.slice(0, 7)) : month;
    for (; empty < month; empty = nextMonth(empty)) {
      openings.push({ month: empty, startBalance: roundMoney(start) });
    }
    openings.push({ month, startBalance: roundMoney(start) });
  });
  const last = rows.at(-1);
  if (last && last.date < today && last.date === lastDayOfMonth(last.date.slice(0, 7))) {
    openings.push({
      month: nextMonth(last.date.slice(0, 7)),
      startBalance: roundMoney(last.balance ?? 0),
    });
  }
  return openings;
}
