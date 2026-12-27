import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createMemoryRepository } from './data/memoryRepository';
import type { TrackerData } from './data/repository';
import type { Holding } from './schema/holdings';
import type { Budget } from './schema/records';
import { defaultSettings } from './schema/settings';
import { Shell } from './Shell';
import { useTracker } from './store/tracker';

// jsdom has no ResizeObserver or native dialogs.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
HTMLDialogElement.prototype.showModal = function showModal() {
  this.open = true;
};
Element.prototype.scrollIntoView = () => {};

const fund: Holding = {
  id: 'fund',
  kind: 'investment',
  type: 'Mutual Funds',
  name: 'Index fund',
  member: 'A',
  date: '2026-01-01',
  openingInvested: 100_000,
  openingValue: 100_000,
  monthly: 10_000,
  autoContribute: true,
  autoStart: '2027-01-05',
};
const salary = (month: string) => ({
  id: month,
  date: `${month}-01`,
  member: 'A',
  source: 'Salary',
  amount: 100_000,
});

const open = (path: string, seed: Partial<TrackerData>) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Shell
        repository={createMemoryRepository({
          settings: [{ ...defaultSettings(), onboardingDone: true }],
          ...seed,
        })}
      />
    </MemoryRouter>,
  );

const at = (time: string) => vi.setSystemTime(new Date(time));
/** Coming back to an app that stayed open, as a phone or a browser tab reports it. */
const comeBack = () => fireEvent(document, new Event('visibilitychange'));

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'] }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  useTracker.setState({ profile: null, tourOpen: false, toast: null });
});

test('an app left open overnight moves on to the new day when it comes back', async () => {
  at('2027-01-04T22:00:00');
  open('/', { holdings: [fund], income: [salary('2027-01')] });
  expect(await screen.findByText(/Monday,? 4 January/)).toBeDefined();
  const posted = () => useTracker.getState().data.contributions.map((row) => row.date);
  expect(posted()).toEqual([]);

  at('2027-01-05T08:00:00');
  comeBack();
  expect(await screen.findByText(/Tuesday,? 5 January/)).toBeDefined();
  // What was scheduled for today is added too, once, without reopening the app.
  await waitFor(() => expect(posted()).toEqual(['2027-01-05']));
  comeBack();
  expect(posted()).toEqual(['2027-01-05']);
});

test('Money moves to the new month and new entries to the new day, but not ones chosen', async () => {
  at('2027-01-31T22:00:00');
  open('/cash-flow', { income: [salary('2027-01')], expenses: [] });
  const dates = () => screen.getAllByLabelText<HTMLInputElement>('Date').map((box) => box.value);
  await screen.findAllByLabelText('Date');
  const picker = () =>
    screen.getByLabelText<HTMLSelectElement>(/^Month$|Choose month|Month shown/i);
  expect(dates()).toEqual(['2027-01-31', '2027-01-31']);
  // One form has a date typed in, so it stays.
  fireEvent.change(screen.getAllByLabelText('Date')[1] as HTMLElement, {
    target: { value: '2027-01-20' },
  });

  at('2027-02-01T08:00:00');
  comeBack();
  await waitFor(() => expect(dates()).toEqual(['2027-02-01', '2027-01-20']));
  expect(picker().value).toBe('2027-02');

  // A month picked by hand stays through the next change.
  fireEvent.change(picker(), { target: { value: '2027-01' } });
  at('2027-03-01T08:00:00');
  comeBack();
  await waitFor(() => expect(dates()[0]).toBe('2027-03-01'));
  expect(picker().value).toBe('2027-01');
});

const plan: Budget = {
  id: 'fy-2026',
  fy: 2026,
  kids: 0,
  income: 0,
  lines: [
    {
      id: 'rent',
      name: 'Rent',
      group: 'home',
      every: 'month',
      months: [],
      amount: 30_000,
      categories: ['House Rent'],
    },
  ],
};

test('in April, a new budget starts from last year’s plan', async () => {
  at('2027-04-02T10:00:00');
  open('/analytics/budget', { budgets: [plan] });
  const from = within(await screen.findByRole('radiogroup', { name: 'Start from' }));
  expect(from.getByRole('radio', { name: 'Last year’s plan' }).getAttribute('aria-checked')).toBe(
    'true',
  );
  // ₹30,000 a month, up 6%.
  expect((await screen.findByRole('button', { name: /^Rent/ })).textContent).toContain('₹31,800');
  fireEvent.change(screen.getByLabelText('Prices up by (%)'), { target: { value: '10' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save this plan' }));
  await waitFor(() => expect(useTracker.getState().data.budgets).toHaveLength(2));
  const saved = useTracker.getState().data.budgets.find((row) => row.fy === 2027);
  expect(saved?.lines[0]).toMatchObject({ name: 'Rent', amount: 33_000 });
});

test('the budget page left open over 31 March moves to the new year', async () => {
  at('2027-03-31T22:00:00');
  open('/analytics/budget', { budgets: [plan] });
  expect(await screen.findByText('Planned for FY 2026-27')).toBeDefined();
  at('2027-04-01T08:00:00');
  comeBack();
  expect(await screen.findByText('Planned for FY 2027-28')).toBeDefined();
});

test('in March, the reminder opens next year’s budget', async () => {
  at('2027-03-20T10:00:00');
  open('/', { budgets: [plan], income: [salary('2027-03')] });
  fireEvent.click(await screen.findByRole('button', { name: /attention/i }));
  fireEvent.click(await screen.findByRole('link', { name: /Plan your budget for FY 2027-28/ }));
  expect(await screen.findByText('Planned for FY 2027-28')).toBeDefined();
});

test('through April, Income shows last year', async () => {
  at('2027-04-15T10:00:00');
  open('/analytics/income', { income: ['2027-02', '2027-03', '2027-04'].map(salary) });
  const year = await screen.findByLabelText<HTMLSelectElement>('Financial year');
  expect(year.value).toBe('2026');
  expect(screen.getByText(/FY 2027-28 shows here once it has a full month/)).toBeDefined();
  expect(await screen.findByText('Where your money comes from')).toBeDefined();
});
