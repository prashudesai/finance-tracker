import type { Expense, Income } from '../../schema/records';
import type { StatementLine } from '../statement';
import type { Direction } from '../statement/amounts';

// ---------------------------------------------------------------------------------------------
// What each line is

/** A name for who was paid or who paid, from a narration such as UPI/DR/412/SWIGGY/YESB/x. */
export function payeeOf(description: string): string {
  const NOISE =
    /^(upi|dr|cr|sal|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|neft|imps|rtgs|pos|ach|nach|ecs|mmt|inb|ib|mob|bil|billpay|to|from|by|transfer|trf|txn|ref|payment|paid|via|the|and|for|ltd|limited|pvt|private|india|bank|in|on|at|of|ymrp|p2a|p2m|vps|vpa|idfb|hdfc|icic|sbin|utib|kkbk|yesb|pytm|barb|punb|cnrb|ubin|ioba|indb|ibkl|fdrl)$/i;
  const words = description
    .replace(/[^\s/\-]*@[^\s/]*/g, ' ')
    .split(/[\s/\-_*:#|,.]+/)
    .filter((word) => /^[a-z&]{3,}$/i.test(word) && !NOISE.test(word))
    .map((word) => word.toUpperCase())
    .filter((word, index, list) => list.indexOf(word) === index);
  return words.slice(0, 2).join(' ');
}

export type SkipReason =
  'cardBill' | 'cardPayment' | 'refund' | 'ownTransfer' | 'investment' | 'loan' | 'cash';

/** On a card statement: the bill paid to the card, as opposed to a refund. */
const CARD_PAYMENT =
  /payment|thank ?you|received|autopay|auto ?debit|\bneft\b|\bimps\b|\bupi\b|\bbbps\b|net ?banking/i;

export interface Suggestion {
  action: 'income' | 'expense' | 'skip';
  /** The income source or expense category. */
  category: string;
  skip?: SkipReason;
  /** Learned from earlier records, a keyword, or neither. */
  basis: 'learned' | 'keyword' | 'default';
}

const SKIPS: { reason: SkipReason; direction: Direction | 'both'; pattern: RegExp }[] = [
  {
    reason: 'cardBill',
    direction: 'out',
    pattern:
      /credit ?card|\bcc ?(pay|bill)|card ?(bill|payment|dues)|\bcred\b|cred club|cardpay|amex|sbi ?card|autopay.*card/i,
  },
  {
    reason: 'refund',
    direction: 'in',
    pattern: /refund|reversal|reversed|\brev\b|chargeback|cashback|\brfnd\b/i,
  },
  {
    reason: 'ownTransfer',
    direction: 'both',
    pattern:
      /\bself\b|own a\/?c|own account|to own|sweep|fd booking|fixed deposit|\bfd ?(no|a\/c|created|closure|proceeds)|\btd ?(a\/c|booking)|rd installment|recurring deposit/i,
  },
  {
    reason: 'investment',
    direction: 'out',
    pattern:
      /\bsip\b|mutual ?fund|\bmf\b|zerodha|groww|kuvera|\bcoin\b|\bnps\b|\bppf\b|indian clearing|\biccl\b|bse ?ltd|\bnsdl\b|\bcdsl\b|wint ?wealth|grip ?invest|upstox|angel ?one|smallcase|\bpms\b/i,
  },
  { reason: 'loan', direction: 'out', pattern: /\bemi\b|loan|\bhome ?fin|bajaj ?fin/i },
  {
    reason: 'cash',
    direction: 'out',
    pattern: /\batm\b|cash ?wdl|cash ?withdrawal|\bnwd\b|\bawb\b|cash ?w\/d|\bcwdr\b/i,
  },
];

const INCOME_RULES: { pattern: RegExp; names: string[] }[] = [
  { pattern: /salary|\bsal\b|payroll|\bsal ?cr/i, names: ['Salary'] },
  { pattern: /bonus|incentive/i, names: ['Bonus'] },
  {
    pattern: /dividend|\bdiv\b|interest|\bint\.? ?(pd|cr|paid)|\bint\b|coupon/i,
    names: ['Investments', 'Interest'],
  },
  { pattern: /\brent\b|rental/i, names: ['Rental Income', 'Rent'] },
];

const EXPENSE_RULES: { pattern: RegExp; names: string[] }[] = [
  {
    pattern:
      /bigbasket|blinkit|zepto|dmart|d ?mart|grocer|instamart|jiomart|supermarket|more retail|reliance fresh|nature'?s basket|kirana|milk|dairy/i,
    names: ['Groceries', 'Grocery'],
  },
  {
    pattern:
      /swiggy|zomato|restaurant|\bcafe\b|domino|pizza|\beats\b|kfc|mcdonald|starbucks|burger/i,
    names: ['Food', 'Dining', 'Dining out', 'Eating out', 'Food & Dining', 'Restaurants'],
  },
  {
    pattern:
      /apollo|pharm|medplus|hospital|clinic|\b1mg\b|netmeds|diagnostic|\blabs?\b|doctor|medical|dental/i,
    names: ['Healthcare', 'Medical', 'Health'],
  },
  {
    pattern:
      /netflix|prime ?video|hotstar|spotify|bookmyshow|\bpvr\b|inox|youtube|sonyliv|zee5|jiocinema/i,
    names: ['Entertainment', 'Subscriptions'],
  },
  {
    pattern:
      /\blic\b|insurance|policy|premium|hdfc ?life|icici ?pru|max ?life|star ?health|acko|go ?digit|niva ?bupa|care ?health/i,
    names: ['Insurance'],
  },
  {
    pattern: /school|college|\bfees?\b|tuition|university|byju|udemy|coursera|academy|vidyalaya/i,
    names: ['Education'],
  },
  { pattern: /\brent\b|nobroker|housing\.com/i, names: ['House Rent', 'Rent'] },
  {
    pattern:
      /electricity|bescom|msedcl|tneb|tata ?power|adani ?elec|water ?bill|\bgas\b|indane|bharat ?gas|hp ?gas|broadband|airtel|\bjio\b|vodafone|\bvi\b|bsnl|fibernet|recharge|\bdth\b|tata ?play|postpaid/i,
    names: ['Utilities', 'Bills', 'Electricity', 'Household'],
  },
  {
    pattern:
      /petrol|fuel|hpcl|iocl|indian ?oil|bpcl|\bshell\b|\buber\b|\bola\b|rapido|irctc|metro|fastag|parking/i,
    names: ['Transport', 'Fuel', 'Travel', 'Commute'],
  },
  {
    pattern:
      /amazon|flipkart|myntra|ajio|nykaa|meesho|tata ?cliq|croma|reliance ?digital|decathlon|ikea/i,
    names: ['Shopping'],
  },
  {
    pattern:
      /makemytrip|goibibo|indigo|air ?india|vistara|akasa|\boyo\b|airbnb|hotel|cleartrip|yatra/i,
    names: ['Vacation', 'Travel'],
  },
  { pattern: /maintenance|society|mygate|nobrokerhood/i, names: ['Maintenance'] },
];

function pick(names: string[], options: string[]) {
  for (const name of names) {
    const found = options.find((option) => option.toLowerCase() === name.toLowerCase());
    if (found) return found;
  }
  return null;
}

const fallback = (options: string[]) => pick(['Other'], options) ?? options[0] ?? 'Other';

export interface Learned {
  income: Map<string, string>;
  expense: Map<string, string>;
}

/**
 * What each payee was recorded as before, from the notes on earlier records: the most frequent
 * choice, the latest winning a tie. An import saves the narration as the notes, so choices
 * made once are suggested next time.
 */
export function learnPayees(records: {
  income: Pick<Income, 'notes' | 'source' | 'date'>[];
  expenses: Pick<Expense, 'notes' | 'category' | 'date' | 'loanId'>[];
}): Learned {
  const tally = (rows: { notes?: string | undefined; name: string; date: string }[]) => {
    const counts = new Map<string, Map<string, { count: number; latest: string }>>();
    for (const row of rows) {
      if (!row.notes) continue;
      const payee = payeeOf(row.notes);
      if (!payee) continue;
      const names = counts.get(payee) ?? new Map<string, { count: number; latest: string }>();
      const entry = names.get(row.name) ?? { count: 0, latest: '' };
      names.set(row.name, {
        count: entry.count + 1,
        latest: row.date > entry.latest ? row.date : entry.latest,
      });
      counts.set(payee, names);
    }
    const result = new Map<string, string>();
    for (const [payee, names] of counts) {
      const best = [...names].sort(
        (a, b) => b[1].count - a[1].count || b[1].latest.localeCompare(a[1].latest),
      )[0];
      if (best) result.set(payee, best[0]);
    }
    return result;
  };
  return {
    income: tally(
      records.income.map((row) => ({ notes: row.notes, name: row.source, date: row.date })),
    ),
    expense: tally(
      records.expenses
        .filter((row) => !row.loanId)
        .map((row) => ({ notes: row.notes, name: row.category, date: row.date })),
    ),
  };
}

/**
 * What a line most likely is. On a card statement, purchases are spending and payments and
 * refunds are left out. Card bills, refunds, transfers between your own accounts,
 * investments, loan EMIs and cash withdrawals are left out to begin with, as each is recorded
 * elsewhere or would count something twice. The rest follows what this payee was recorded as
 * before, then keywords, then Other.
 */
export function suggest(
  line: Pick<StatementLine, 'description' | 'direction'>,
  options: {
    incomeSources: string[];
    expenseCategories: string[];
    learned?: Learned;
    /** A credit card statement: purchases are spending, and credits are never income. */
    card?: boolean;
  },
): Suggestion {
  const text = line.description;
  if (options.card && line.direction === 'in') {
    // The bill paid, or a refund: neither is income, and the purchase was already counted.
    return {
      action: 'skip',
      category: fallback(options.expenseCategories),
      skip:
        CARD_PAYMENT.test(text) && !/refund|reversal|cashback/i.test(text)
          ? 'cardPayment'
          : 'refund',
      basis: 'keyword',
    };
  }
  const action = line.direction === 'in' ? 'income' : 'expense';
  const names = action === 'income' ? options.incomeSources : options.expenseCategories;
  const learned = (action === 'income' ? options.learned?.income : options.learned?.expense)?.get(
    payeeOf(text),
  );
  const skip = SKIPS.find(
    (rule) =>
      // A purchase on the card is never the card's bill, whatever the merchant is called.
      !(options.card && rule.reason === 'cardBill') &&
      (rule.direction === 'both' || rule.direction === line.direction) &&
      rule.pattern.test(text),
  );
  if (skip) {
    return {
      action: 'skip',
      category: learned && names.includes(learned) ? learned : fallback(names),
      skip: skip.reason,
      basis: 'keyword',
    };
  }
  if (learned && names.includes(learned)) return { action, category: learned, basis: 'learned' };
  const rules = action === 'income' ? INCOME_RULES : EXPENSE_RULES;
  for (const rule of rules) {
    if (!rule.pattern.test(text)) continue;
    const name = pick(rule.names, names);
    if (name) return { action, category: name, basis: 'keyword' };
  }
  return { action, category: fallback(names), basis: 'default' };
}
