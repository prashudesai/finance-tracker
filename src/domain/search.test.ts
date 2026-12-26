import { emptyTrackerData } from '../data/repository';
import { searchRecords } from './search';

const income = (id: string, source: string, amount: number, date = '2026-01-01') => ({
  id,
  date,
  member: 'Sam',
  source,
  amount,
});

const data = {
  ...emptyTrackerData(),
  income: [income('a', 'Salary', 25_000), income('b', 'Bonus', 9000, '2026-02-01')],
  expenses: [
    {
      id: 'c',
      date: '2026-01-05',
      category: 'Groceries',
      subcategory: '',
      amount: 500,
      isAnnual: false,
    },
  ],
};
const search = (query: string, kind: Parameters<typeof searchRecords>[2] = 'all') =>
  searchRecords(data, query, kind, '2026-03-01');

test('short queries find nothing', () => {
  expect(search('s').total).toBe(0);
});

test('amounts match with or without Indian formatting', () => {
  expect(search('25000').results[0]?.id).toBe('a');
  expect(search('₹25,000').results[0]?.id).toBe('a');
});

test('every term must match', () => {
  expect(search('salary sam').total).toBe(1);
  expect(search('salary jo').total).toBe(0);
});

test('the kind filter narrows results and newest comes first', () => {
  expect(search('sam').results.map((row) => row.id)).toEqual(['b', 'a']);
  expect(search('2026', 'expense').results.map((row) => row.id)).toEqual(['c']);
});

test('results are capped while the total stays complete', () => {
  const many = {
    ...data,
    income: Array.from({ length: 50 }, (_, index) => income(`i${index}`, 'Salary', 100)),
  };
  const found = searchRecords(many, 'salary', 'all', '2026-03-01');
  expect(found.total).toBe(50);
  expect(found.results).toHaveLength(40);
});

describe('dates', () => {
  const dated = {
    ...emptyTrackerData(),
    income: [
      income('nov', 'Salary', 100, '2026-11-05'),
      income('day', 'Salary', 100, '2025-11-26'),
      income('old', 'Bonus', 100, '2025-11-05'),
      income('mar', 'Salary', 100, '2026-03-05'),
      income('car', 'Maruti sale', 100, '2026-06-01'),
    ],
  };
  const found = (query: string) =>
    searchRecords(dated, query, 'all', '2026-12-01').results.map((row) => row.id);

  test('a month and year, however they are typed', () => {
    for (const query of ['Nov 2026', 'november 2026', '2026-11']) {
      expect(found(query), query).toEqual(['nov']);
    }
    expect(found('salary nov')).toEqual(['nov', 'day']);
    expect(found('Bonus nov 2025')).toEqual(['old']);
    expect(found('Bonus nov 2026')).toEqual([]);
  });

  test('a full date', () => {
    for (const query of ['5 nov 2026', '5th november 26', 'Nov 5, 2026', '05/11/2026', '5-11-26']) {
      expect(found(query), query).toEqual(['nov']);
    }
    expect(found('5 nov')).toEqual(['nov', 'old']);
  });

  test('two digits after a month are a day or a year', () => {
    expect(found('nov 26')).toEqual(['nov', 'day']);
  });

  test('a month can still be part of a name', () => {
    expect(found('mar')).toEqual(['car', 'mar']);
    expect(found('maruti')).toEqual(['car']);
  });
});

test('words match from their start, and the middle only when nothing else does', () => {
  const spending = {
    ...emptyTrackerData(),
    income: [income('car', 'Car sale', 100), income('health', 'Healthcare refund', 100)],
  };
  const found = (query: string) =>
    searchRecords(spending, query, 'all', '2026-03-01').results.map((row) => row.id);
  expect(found('car')).toEqual(['car']);
  expect(found('care')).toEqual(['health']);
});

test('pages are found by name and by what people call them', () => {
  const pages = (query: string, kind: Parameters<typeof searchRecords>[2] = 'all') =>
    search(query, kind).pages.map((page) => page.title);
  expect(pages('budget')).toEqual(['Yearly budget', 'Budget vs actual']);
  expect(pages('backup')).toEqual(['Data & backup']);
  expect(pages('tax')).toEqual(['Date range reports']);
  expect(pages('retire')).toEqual(['Retirement planner']);
  expect(pages('dark')).toEqual(['Appearance']);
  expect(pages('b')).toEqual([]);
  expect(pages('nov 2026')).toEqual([]);
  // Choosing a type of record leaves out the pages that aren't about it.
  expect(pages('budget', 'expense')).toEqual([]);
  expect(pages('premium', 'insurance')).toEqual(['Insurance']);
});
