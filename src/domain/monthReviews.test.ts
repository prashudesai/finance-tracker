import { emptyTrackerData, type RecordWrite, type TrackerData } from '../data/repository';
import { monthsToReview } from './analytics/reviews';
import { buildChange, undoWrites } from './changes';
import { reviewList, reviewWrites } from './monthReviews';

const TODAY = '2026-11-10';

/** August to October, leaving the given amounts unexplained, with November open. */
const household = (gaps: [number, number, number]): TrackerData => {
  const months = ['2026-08', '2026-09', '2026-10', '2026-11'];
  let balance = 5_00_000;
  return {
    ...emptyTrackerData(),
    income: months.slice(0, 3).map((month) => ({
      id: month,
      date: `${month}-01`,
      member: 'A',
      source: 'Salary',
      amount: 1_00_000,
    })),
    monthlyBalances: months.map((month, index) => {
      const row = { month, startBalance: balance };
      balance += 1_00_000 - (gaps[index] ?? 0);
      return row;
    }),
  } as TrackerData;
};

const apply = (data: TrackerData, writes: RecordWrite[]) => {
  const next = structuredClone(data) as unknown as Record<string, { id?: string }[]>;
  for (const write of writes) {
    const rows = (next[write.collection] ?? []).filter((row) => row.id !== write.id);
    if (write.type === 'set') rows.push(write.value as { id: string });
    next[write.collection] = rows;
  }
  return next as unknown as TrackerData;
};

test('ordinary months are ready together, and unusual gaps are kept apart', () => {
  const list = reviewList(household([4_000, 0, 80_000]), TODAY);
  expect(list.ready).toEqual([
    { month: '2026-09', unrecorded: 0 },
    { month: '2026-08', unrecorded: 4_000 },
  ]);
  expect(list.gaps).toEqual([{ month: '2026-10', direction: 'missing', amount: 80_000 }]);
  expect(list.needBalance).toEqual([]);
});

test('extra money in the bank is a gap too', () => {
  expect(reviewList(household([0, -20_000, 0]), TODAY).gaps).toEqual([
    { month: '2026-09', direction: 'extra', amount: 20_000 },
  ]);
});

test('a month without its closing balance asks for one', () => {
  const data = household([0, 0, 0]);
  data.monthlyBalances = data.monthlyBalances.filter((row) => row.month !== '2026-11');
  expect(reviewList(data, TODAY).needBalance).toEqual(['2026-10']);
});

test('months marked together save their unrecorded spending and leave the list', () => {
  const data = household([4_000, 3_000, 2_000]);
  const writes = reviewList(data, TODAY).ready.flatMap(({ month }) =>
    reviewWrites(data, month, TODAY),
  );
  const after = apply(data, writes);
  expect(after.expenses.map((row) => row.amount).sort()).toEqual([2_000, 3_000, 4_000]);
  expect(monthsToReview(after, TODAY)).toEqual([]);
});

test('undoing a review puts the month back on the list, not only its expense', () => {
  const data = household([4_000, 0, 0]);
  const writes = ['2026-08', '2026-09'].flatMap((month) => reviewWrites(data, month, TODAY));
  const change = buildChange(data, writes, { id: 'c', at: `${TODAY}T10:00:00Z`, actor: 'A' });
  expect(change?.summary).toBe('Reviewed 2 months');
  const after = apply(data, writes);
  expect(monthsToReview(after, TODAY)).toEqual(['2026-10']);
  if (!change) throw new Error('Nothing was logged');
  const undone = apply(after, undoWrites(after, change));
  expect(undone.expenses).toEqual([]);
  expect(monthsToReview(undone, TODAY)).toEqual(['2026-10', '2026-09', '2026-08']);
});

test('reviewing again updates a saved house expense, and removes one no longer needed', () => {
  const first = household([4_000, 0, 0]);
  const saved = apply(first, reviewWrites(first, '2026-08', TODAY));
  const forgot = (amount: number): TrackerData => ({
    ...saved,
    expenses: [
      ...saved.expenses,
      {
        id: 'late',
        date: '2026-08-10',
        category: 'Healthcare',
        subcategory: '',
        isAnnual: false,
        amount,
      },
    ],
  });
  expect(reviewList(forgot(1_500), TODAY).ready).toContainEqual({
    month: '2026-08',
    unrecorded: 2_500,
  });
  const cleared = apply(forgot(4_000), reviewWrites(forgot(4_000), '2026-08', TODAY));
  expect(cleared.expenses.map((row) => row.id)).toEqual(['late']);
});
