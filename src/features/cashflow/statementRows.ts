import type { optionLists } from '../../domain/options';
import type { TrackerData } from '../../data/repository';
import { isAnyHouseExpense } from '../../domain/analytics/houseExpense';
import type { StatementLine, ParsedStatement } from '../../domain/statement';
import { refundsRecorded, alreadyRecorded, matchRefunds } from '../../domain/statement/match';
import { type SkipReason, learnPayees, suggest, payeeOf } from '../../domain/statement/suggest';
import type { Income, Expense } from '../../schema/records';

/** A statement line, with what will be done with it. */
export interface Row {
  line: StatementLine;
  include: boolean;
  kind: 'income' | 'expense';
  category: string;
  payee: string;
  skip?: SkipReason;
  /** The record this line seems to be already. */
  recorded?: Income | Expense;
  /** A refund's purchase: another line here, `line:12`, or a saved expense's id. */
  refundOf?: string;
  /** Chosen by hand, so later choices for the same payee leave it alone. */
  edited: boolean;
}

/** Each line with what it looks like, matched against what's recorded and refunds to purchases. */
export function startingRows(
  parsed: ParsedStatement,
  data: Pick<TrackerData, 'income' | 'expenses'>,
  options: ReturnType<typeof optionLists>,
  card: boolean,
): Row[] {
  const learned = learnPayees({ income: data.income, expenses: data.expenses });
  const expenses = data.expenses.filter((row) => !isAnyHouseExpense(row));
  const suggestions = parsed.lines.map((line) =>
    suggest(line, {
      incomeSources: options.incomeSources,
      expenseCategories: options.expenseCategories,
      learned,
      card,
    }),
  );
  const refunds = parsed.lines.filter((_, index) => suggestions[index]?.skip === 'refund');
  const taken = refundsRecorded(refunds, expenses);
  const recorded = new Map([
    ...alreadyRecorded(
      parsed.lines.filter((line) => !taken.has(line.line)),
      { income: data.income, expenses },
    ),
    ...taken,
  ]);
  const byId = new Map<string, Income | Expense>(
    [...data.income, ...expenses].map((row) => [row.id, row]),
  );
  // What a refund can come off: this statement's new purchases, and saved spending. Loan
  // payments and scheduled entries keep the amounts their schedules expect.
  const matches = matchRefunds(
    refunds.filter((line) => !recorded.has(line.line)),
    [
      ...parsed.lines
        .filter(
          (line, index) =>
            line.direction === 'out' &&
            !recorded.has(line.line) &&
            suggestions[index]?.action === 'expense',
        )
        .map((line) => ({ ...line, key: `line:${line.line}` })),
      ...expenses
        .filter((row) => row.notes && !row.loanId && !row.recurringRuleId)
        .map((row) => ({
          key: row.id,
          date: row.date,
          amount: row.amount,
          description: row.notes ?? '',
        })),
    ],
  );
  return parsed.lines.map((line, index) => {
    const suggestion = suggestions[index] as ReturnType<typeof suggest>;
    const match = recorded.get(line.line);
    const refundOf = matches.get(line.line);
    return {
      line,
      kind: line.direction === 'in' ? 'income' : 'expense',
      category: suggestion.category,
      include: refundOf !== undefined || (suggestion.action !== 'skip' && !match),
      payee: payeeOf(line.description),
      ...(suggestion.skip ? { skip: suggestion.skip } : {}),
      ...(match ? { recorded: byId.get(match) } : {}),
      ...(refundOf ? { refundOf } : {}),
      edited: false,
    } satisfies Row;
  });
}
