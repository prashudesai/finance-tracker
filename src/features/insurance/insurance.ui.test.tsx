import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { createMemoryRepository } from '../../data/memoryRepository';
import type { TrackerData } from '../../data/repository';
import { addDays, addMonths } from '../../domain/calendar';
import { premiumExpense } from '../../domain/insurance';
import { defaultSettings } from '../../schema/settings';
import type { Policy } from '../../schema/records';
import { Shell } from '../../Shell';
import { useTracker } from '../../store/tracker';
import { localDate } from '../../ui/format';

// jsdom has no ResizeObserver or native dialogs.
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
HTMLDialogElement.prototype.showModal = function showModal() {
  this.open = true;
};
HTMLDialogElement.prototype.close = function close() {
  this.open = false;
};
Element.prototype.scrollIntoView = () => {};

const today = localDate();
const health: Policy = {
  id: 'health',
  kind: 'health',
  name: 'Family health',
  number: 'SH-2210-4821',
  people: [],
  cover: 10_00_000,
  premium: 24_000,
  every: 'year',
  renewsOn: addDays(today, 12),
};
const saved = () => useTracker.getState().data;

const show = (data: Partial<TrackerData> = {}, state?: object) =>
  render(
    <MemoryRouter initialEntries={[{ pathname: '/insurance', state }]}>
      <Shell
        repository={createMemoryRepository({
          settings: [{ ...defaultSettings(), onboardingDone: true }],
          ...data,
        })}
      />
    </MemoryRouter>,
  );
const dialog = async (name: string) =>
  within(await screen.findByRole('dialog', { name, hidden: true }));

afterEach(() => {
  cleanup();
  useTracker.setState({ profile: null, tourOpen: false, toast: null });
  vi.restoreAllMocks();
});

test('a policy is added, and what is missing is said', async () => {
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Add policy' }));
  const form = await dialog('Add a policy');
  fireEvent.click(form.getByRole('radio', { name: 'Life', hidden: true }));
  expect((form.getByLabelText('Name') as HTMLInputElement).value).toBe('Term life');
  fireEvent.click(form.getByRole('button', { name: 'Add policy', hidden: true }));
  expect(form.getByText('Enter the premium you pay.')).toBeDefined();
  expect(form.getByText('Pick the next renewal date.')).toBeDefined();
  expect(saved().policies).toEqual([]);

  fireEvent.change(form.getByLabelText('Cover amount (₹, optional)'), {
    target: { value: '15000000' },
  });
  fireEvent.change(form.getByLabelText('Premium (₹)'), { target: { value: '22000' } });
  fireEvent.change(form.getByLabelText('Next renewal or premium date'), {
    target: { value: addMonths(today, 8) },
  });
  fireEvent.click(form.getByRole('button', { name: 'Add policy', hidden: true }));
  const cover = within(await screen.findByRole('region', { name: 'Cover' }));
  expect(cover.getByText('₹1.5 Cr')).toBeDefined();
  expect(screen.getByText('1 policy has no nominee recorded')).toBeDefined();
  expect(saved().policies[0]).toMatchObject({ kind: 'life', premium: 22_000, people: [] });
});

test('renewing moves the date on and adds the premium once', async () => {
  show({ policies: [health] }, { policy: 'health' });
  const details = await dialog('Family health');
  expect(details.getByText('Due in 12 days')).toBeDefined();
  fireEvent.click(details.getByRole('button', { name: 'Mark as renewed', hidden: true }));
  const form = await dialog('Renew Family health');
  fireEvent.change(form.getByLabelText('Premium paid (₹)'), { target: { value: '26000' } });
  fireEvent.click(form.getByRole('button', { name: 'Mark as renewed', hidden: true }));
  await waitFor(() =>
    expect(saved().policies[0]).toMatchObject({
      premium: 26_000,
      renewsOn: addMonths(addDays(today, 12), 12),
    }),
  );
  expect(saved().expenses).toMatchObject([
    { amount: 26_000, category: 'Insurance', subcategory: 'Health insurance', date: today },
  ]);
});

test('a premium already in expenses is not added again', async () => {
  const paid = premiumExpense(health, { id: 'card', date: addDays(today, -2), amount: 24_000 });
  show({ policies: [health], expenses: [paid] }, { policy: 'health' });
  fireEvent.click(
    (await dialog('Family health')).getByRole('button', { name: 'Mark as renewed', hidden: true }),
  );
  const form = await dialog('Renew Family health');
  const tick = form.getByRole('checkbox', { hidden: true }) as HTMLInputElement;
  expect(tick.checked).toBe(false);
  expect(form.getByText(/already recorded on/)).toBeDefined();
  fireEvent.click(form.getByRole('button', { name: 'Mark as renewed', hidden: true }));
  await waitFor(() => expect(saved().policies[0]?.renewsOn).not.toBe(health.renewsOn));
  expect(saved().expenses).toEqual([paid]);
});

test('the policy number stays hidden until asked for', async () => {
  show({ policies: [health] }, { policy: 'health' });
  const details = await dialog('Family health');
  expect(details.queryByText('SH-2210-4821')).toBeNull();
  expect(details.getByText('•••• 4821')).toBeDefined();
  fireEvent.click(details.getByRole('button', { name: 'Show policy number', hidden: true }));
  expect(details.getByText('SH-2210-4821')).toBeDefined();
});

test('deleting a policy keeps the premiums already paid', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  const paid = premiumExpense(health, { id: 'x', date: today, amount: 24_000 });
  show({ policies: [health], expenses: [paid] }, { policy: 'health' });
  fireEvent.click(
    (await dialog('Family health')).getByRole('button', { name: 'Delete', hidden: true }),
  );
  await waitFor(() => expect(saved().policies).toEqual([]));
  expect(saved().expenses).toEqual([paid]);
});
