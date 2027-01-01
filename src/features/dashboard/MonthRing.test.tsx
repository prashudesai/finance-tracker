import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';
import type { MonthBank } from '../../domain/analytics/netWorth';
import { formatAmount } from '../../ui/format';
import { MonthRing } from './MonthRing';

const show = (bank: MonthBank, figures: Partial<Parameters<typeof MonthRing>[0]> = {}) =>
  render(
    <MemoryRouter>
      <MonthRing
        bank={bank}
        borrowed={12_00_000}
        income={5_68_420}
        invested={1_00_00_000}
        month="2027-01"
        repaid={50_000}
        spent={38_150}
        spentChange={null}
        {...figures}
      />
    </MemoryRouter>,
  );

/** The word and figure in the middle of the ring. */
const middle = (container: HTMLElement) =>
  [...container.querySelectorAll('svg text')].map((row) => row.textContent);

/** How much of the ring is filled, from 0 to 1. */
const filled = (container: HTMLElement) =>
  [...container.querySelectorAll<SVGElement>('svg circle[style]')].reduce(
    (total, arc) => total + Number.parseFloat(arc.style.strokeDasharray) + 2,
    0,
  ) /
  (2 * Math.PI * 38);

test('investing more than the month brought in is not short while the bank covers it', () => {
  const { container } = show({ started: 84_26_625, now: 1_06_895 });
  expect(middle(container)).toEqual(['left', formatAmount(1_06_895)]);
  // ₹84,26,625 + ₹5,68,420 + ₹12,00,000 less what went out is the ₹1,06,895 left.
  expect(screen.getByText('Started with').closest('div')?.textContent).toContain('₹84,26,625');
});

test('the ring is filled by what went out of the opening balance as well as the income', () => {
  const { container } = show(
    { started: 1_00_000, now: 1_50_000 },
    { income: 1_00_000, borrowed: 0, invested: 50_000, repaid: 0, spent: 0 },
  );
  expect(middle(container)).toEqual(['left', formatAmount(1_50_000)]);
  expect(filled(container)).toBeCloseTo(0.25, 2);
});

test('more going out than the bank held is short by the difference', () => {
  const { container } = show(
    { started: 20_000, now: 0 },
    { income: 10_000, borrowed: 0, invested: 0, repaid: 0, spent: 45_000 },
  );
  expect(middle(container)).toEqual(['short', formatAmount(15_000)]);
});

test('without a bank balance, it is the month’s own money', () => {
  const none = { started: null, now: null };
  const { container, unmount } = show(none, { income: 1_00_000, borrowed: 0, invested: 0 });
  expect(middle(container)).toEqual(['left', formatAmount(11_850)]);
  expect(screen.queryByText('Started with')).toBeNull();
  unmount();
  const over = show(none, { income: 0, borrowed: 0, invested: 0 });
  expect(middle(over.container)).toEqual(['short', formatAmount(88_150)]);
});
