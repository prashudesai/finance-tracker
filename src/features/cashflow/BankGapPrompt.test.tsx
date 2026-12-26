import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';
import { bankGap } from '../../domain/bankGap';
import { emptyTrackerData, type TrackerData } from '../../data/repository';
import type { Holding } from '../../schema/holdings';
import { useTracker } from '../../store/tracker';
import { BankGapPrompt } from './BankGapPrompt';

const deposit = {
  id: 'fd',
  kind: 'investment',
  type: 'Fixed Deposits',
  name: 'Bank FD',
  member: 'A',
  date: '2026-10-12',
  openingInvested: 60_000,
  openingValue: 60_000,
  monthly: 0,
  autoContribute: false,
} as Holding;

test('one tap marks the investment behind the gap as paid from the bank', () => {
  const data: TrackerData = {
    ...emptyTrackerData(),
    income: [{ id: 'i', date: '2026-10-01', member: 'A', source: 'Salary', amount: 1_00_000 }],
    monthlyBalances: [
      { month: '2026-10', startBalance: 10_000 },
      { month: '2026-11', startBalance: 45_000 },
    ],
    holdings: [deposit],
  };
  const commit = vi.fn();
  useTracker.setState({ data, commit, canEdit: true });
  const gap = bankGap(data, '2026-10');
  if (!gap) throw new Error('There should be a gap.');
  render(
    <MemoryRouter>
      <BankGapPrompt gap={gap} month="2026-10" />
    </MemoryRouter>,
  );
  expect(screen.getByText('₹65,000 left the bank with no record')).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: /was paid from the bank/ }));
  expect(commit).toHaveBeenCalledWith([
    { type: 'set', collection: 'holdings', id: 'fd', value: { ...deposit, fromBank: true } },
  ]);
});
