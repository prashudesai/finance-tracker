import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import { emptyTrackerData, type RecordWrite, type TrackerData } from '../../data/repository';
import type { Holding } from '../../schema/holdings';
import type { Loan } from '../../schema/records';
import { useTracker } from '../../store/tracker';
import { LeftOutPrompt } from './LeftOutPrompt';

const data: TrackerData = {
  ...emptyTrackerData(),
  income: [{ id: 'i', date: '2026-12-01', member: 'A', source: 'Salary', amount: 1_00_000 }],
  holdings: [
    {
      id: 'bond',
      kind: 'investment',
      type: 'Bonds',
      name: 'Gold bond',
      member: 'A',
      date: '2026-06-01',
      openingInvested: 2_00_000,
      openingValue: 2_00_000,
      monthly: 0,
      autoContribute: false,
    } as Holding,
  ],
  withdrawals: [{ id: 'w', holdingId: 'bond', date: '2026-12-20', amount: 25_000 }],
  monthlyBalances: [
    { month: '2026-12', startBalance: 50_000 },
    { month: '2027-01', startBalance: 1_40_000 },
  ],
};
const commit = vi.fn<(writes: RecordWrite[]) => void>();
const show = (canEdit = true, records = data) => {
  useTracker.setState({ data: records, commit, canEdit });
  render(<LeftOutPrompt today="2027-01-01" />);
};
const saved = (raised: string[]) => ({
  type: 'set',
  collection: 'withdrawals',
  id: 'w',
  value: { ...data.withdrawals[0], raised },
});

beforeEach(() => commit.mockClear());

test('one tap adds a withdrawal to the balance that left it out', () => {
  show();
  expect(screen.getByText('₹25,000 may be missing from your bank balance')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: 'Add to bank: ₹25,000 from Gold bond' }));
  expect(commit).toHaveBeenCalledExactlyOnceWith([
    saved(['2027-01']),
    {
      type: 'set',
      collection: 'monthlyBalances',
      id: '2027-01',
      value: { month: '2027-01', startBalance: 1_65_000 },
    },
  ]);
});

test('one that was spent keeps the balance as typed, and is settled', () => {
  show();
  fireEvent.click(screen.getByRole('button', { name: 'It was spent: ₹25,000 from Gold bond' }));
  expect(commit).toHaveBeenCalledExactlyOnceWith([saved([])]);
});

test('a gold loan nobody was asked about is added with one tap, or said to be elsewhere', () => {
  const loan: Loan = {
    id: 'g',
    type: 'Gold Loan',
    member: '',
    date: '2027-01-01',
    principal: 3_00_000,
    openingRate: 9,
    openingEmi: 0,
    changes: [],
  };
  show(true, { ...data, withdrawals: [], loans: [loan] });
  fireEvent.click(screen.getByRole('button', { name: 'Add to bank: ₹3,00,000 from Gold Loan' }));
  const write = (value: Loan) => [{ type: 'set', collection: 'loans', id: 'g', value }];
  expect(commit).toHaveBeenLastCalledWith(write({ ...loan, toBank: true }));
  fireEvent.click(screen.getByRole('button', { name: 'Went elsewhere: ₹3,00,000 from Gold Loan' }));
  expect(commit).toHaveBeenLastCalledWith(write({ ...loan, toBank: false }));
});

test('someone who can only view is not asked', () => {
  show(false);
  expect(screen.queryByRole('region')).toBeNull();
});
