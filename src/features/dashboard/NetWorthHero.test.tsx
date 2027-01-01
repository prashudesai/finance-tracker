import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, expect, test, vi } from 'vitest';
import { emptyTrackerData } from '../../data/repository';
import { NetWorthHero } from './NetWorthHero';

/** A fund worth a different amount at the end of each month, from January 2026 to 2027. */
const WORTH = [100, 110, 120, 130, 140, 150, 160, 180, 200, 230, 260, 300, 340];
const monthAt = (index: number) =>
  index < 12 ? `2026-${String(index + 1).padStart(2, '0')}` : '2027-01';
const data = {
  ...emptyTrackerData(),
  holdings: [
    {
      id: 'h',
      kind: 'investment' as const,
      type: 'Mutual Funds',
      name: 'Index fund',
      member: 'A',
      date: '2026-01-01',
      openingInvested: 1_00_000,
      openingValue: 1_00_000,
      monthly: 0,
      autoContribute: false,
    },
  ],
  valuations: WORTH.map((value, index) => ({
    id: `v${index}`,
    holdingId: 'h',
    date: `${monthAt(index)}-10`,
    value: value * 1000,
  })),
};

const show = () =>
  render(
    <MemoryRouter>
      <NetWorthHero data={data} today="2027-01-15" />
    </MemoryRouter>,
  );
const card = () => screen.getByRole('region', { name: 'Net worth' }).textContent;

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});

test.each([
  ['1M', '₹40,000', 'in 1 month'],
  ['3M', '₹1,10,000', 'in 3 months'],
  ['6M', '₹1,80,000', 'in 6 months'],
  ['1Y', '₹2,40,000', 'in a year'],
])('%s compares today with that long ago', (range, change, words) => {
  show();
  fireEvent.click(screen.getByRole('button', { name: range }));
  expect(screen.getByRole('button', { name: range, pressed: true })).toBeDefined();
  expect(card()).toContain(change);
  expect(card()).toContain(words);
});

test('the ranges run from shortest to longest, and the one chosen is remembered', () => {
  show();
  const ranges = screen.getByRole('group', { name: 'Net worth range' });
  expect([...ranges.children].map((row) => row.textContent)).toEqual([
    '1M',
    '3M',
    '6M',
    '1Y',
    'All',
  ]);
  expect(screen.getByRole('button', { name: '6M', pressed: true })).toBeDefined();
  fireEvent.click(screen.getByRole('button', { name: '3M' }));
  cleanup();
  show();
  expect(screen.getByRole('button', { name: '3M', pressed: true })).toBeDefined();
  expect(card()).toContain('in 3 months');
});
