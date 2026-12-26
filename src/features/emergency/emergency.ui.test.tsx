import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { createMemoryRepository } from '../../data/memoryRepository';
import type { TrackerData } from '../../data/repository';
import { emergencySummary } from '../../domain/emergency';
import { defaultSettings } from '../../schema/settings';
import type { Holding } from '../../schema/holdings';
import type { Policy } from '../../schema/records';
import { Shell } from '../../Shell';
import { useTracker } from '../../store/tracker';
import { localDate } from '../../ui/format';
import { downloadSectionsPdf, unprintable } from '../../ui/pdf';
import { emergencySections } from './emergencyPdf';

vi.mock('../../ui/pdf', async (load) => ({
  ...(await load<typeof import('../../ui/pdf')>()),
  downloadSectionsPdf: vi.fn(() => Promise.resolve()),
}));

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

const fd: Holding = {
  id: 'fd',
  kind: 'investment',
  type: 'Fixed Deposits',
  name: 'Bank FD',
  member: 'Alex',
  date: '2026-01-01',
  openingInvested: 4_00_000,
  openingValue: 4_10_000,
  rate: 7,
  monthly: 0,
  autoContribute: false,
  notes: 'Kept',
};
const term: Policy = {
  id: 'term',
  kind: 'life',
  name: 'Term life',
  people: ['Alex'],
  cover: 1_50_00_000,
  premium: 22_000,
  every: 'year',
  renewsOn: '2099-01-01',
};
const settings = [{ ...defaultSettings(), onboardingDone: true, familyMembers: ['Alex', 'Jamie'] }];
const saved = () => useTracker.getState().data;
const show = (data: Partial<TrackerData> = {}, role?: 'viewer') =>
  render(
    <MemoryRouter initialEntries={['/emergency']}>
      <Shell
        repository={createMemoryRepository({ settings, ...data })}
        {...(role ? { account: { name: 'V', email: 'v@example.test', role } as never } : {})}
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

test('gaps are filled in one go, and nothing else on the records changes', async () => {
  show({ holdings: [fd], policies: [term] });
  fireEvent.click(await screen.findByRole('button', { name: /3 gaps to fill/ }));
  const form = await dialog('Fill the gaps');
  const [policyNominee, fdNominee] = form.getAllByLabelText('Nominee');
  if (!policyNominee || !fdNominee) throw new Error('Two nominees expected');
  fireEvent.change(policyNominee, { target: { value: 'Jamie' } });
  fireEvent.change(fdNominee, { target: { value: ' Jamie ' } });
  fireEvent.click(form.getByRole('button', { name: 'Save', hidden: true }));
  await waitFor(() => expect(saved().holdings[0]).toEqual({ ...fd, nominee: 'Jamie' }));
  // The helpline was left empty, so it stays missing.
  expect(saved().policies[0]).toStrictEqual({ ...term, nominee: 'Jamie' });
  expect(await screen.findByRole('button', { name: /1 gap to fill/ })).toBeDefined();
});

test('a contact is added with a number to call, changed and deleted', async () => {
  show();
  fireEvent.click(await screen.findByRole('button', { name: 'Add contact' }));
  let form = await dialog('Add a contact');
  fireEvent.change(form.getByLabelText('Name'), { target: { value: 'R. Mehta' } });
  fireEvent.click(form.getByRole('button', { name: 'Add contact', hidden: true }));
  expect(form.getByText('Enter a phone number.')).toBeDefined();
  expect(saved().emergencyNotes).toEqual([]);
  fireEvent.change(form.getByLabelText('Phone'), { target: { value: '+91 90000 00000' } });
  fireEvent.click(form.getByRole('button', { name: 'Add contact', hidden: true }));
  const call = await screen.findByRole('link', { name: 'Call R. Mehta' });
  expect(call.getAttribute('href')).toBe('tel:+919000000000');

  const added = saved().emergencyNotes[0]?.addedAt;
  fireEvent.click(screen.getByRole('button', { name: 'Edit R. Mehta' }));
  form = await dialog('Edit R. Mehta');
  fireEvent.change(form.getByLabelText('Who they are (optional)'), { target: { value: 'CA' } });
  fireEvent.click(form.getByRole('button', { name: 'Save changes', hidden: true }));
  await waitFor(() => expect(saved().emergencyNotes[0]).toMatchObject({ role: 'CA' }));
  expect(saved().emergencyNotes[0]?.addedAt).toBe(added);

  vi.spyOn(window, 'confirm').mockReturnValue(true);
  fireEvent.click(screen.getByRole('button', { name: 'Edit R. Mehta' }));
  form = await dialog('Edit R. Mehta');
  fireEvent.click(form.getByRole('button', { name: 'Delete', hidden: true }));
  await waitFor(() => expect(saved().emergencyNotes).toEqual([]));
});

test('where something is kept is added, with a warning about passwords', async () => {
  show();
  const section = within(await screen.findByRole('region', { name: 'Where things are kept' }));
  fireEvent.click(section.getByRole('button', { name: 'Add' }));
  const form = await dialog('Add where something is kept');
  expect(form.getByText(/Never write passwords or PINs/)).toBeDefined();
  fireEvent.change(form.getByLabelText('What is it?'), { target: { value: 'Will' } });
  fireEvent.click(form.getByRole('button', { name: 'Add', hidden: true }));
  expect(form.getByText("Say where it's kept.")).toBeDefined();
  fireEvent.change(form.getByLabelText('Where is it kept?'), { target: { value: 'Locker' } });
  fireEvent.click(form.getByRole('button', { name: 'Add', hidden: true }));
  expect(await section.findByText('Locker')).toBeDefined();
});

test('each person has their own summary', async () => {
  show({ holdings: [fd], policies: [term] });
  expect(await screen.findByText('Life cover on Alex')).toBeDefined();
  expect(screen.getByText('Bank FD')).toBeDefined();
  fireEvent.click(screen.getByRole('radio', { name: 'Jamie' }));
  expect(screen.queryByText('Bank FD')).toBeNull();
  expect(screen.getByText('No investments recorded.')).toBeDefined();
  fireEvent.click(screen.getByRole('radio', { name: 'Everyone' }));
  expect(screen.getByText('Bank FD')).toBeDefined();
});

test('the paper copy warns first, and holds what the page shows', async () => {
  show({ holdings: [{ ...fd, nominee: 'Jamie' }], policies: [term] });
  fireEvent.click(await screen.findByRole('button', { name: 'Save a copy to print' }));
  const box = await dialog('Save a copy to print?');
  expect(box.getByText(/The PDF isn't encrypted/)).toBeDefined();
  expect(downloadSectionsPdf).not.toHaveBeenCalled();
  fireEvent.click(box.getByRole('button', { name: 'Save PDF', hidden: true }));
  await waitFor(() => expect(downloadSectionsPdf).toHaveBeenCalledTimes(1));
  const sent = JSON.stringify(vi.mocked(downloadSectionsPdf).mock.calls[0]?.[0]);
  for (const text of ['Emergency summary: Alex', 'Bank FD', 'Nominee: Jamie', 'Rs 1,50,00,000']) {
    expect(sent).toContain(text);
  }
  expect(sent).toContain('Nominee: not recorded');
});

test('letters the PDF cannot print are named before saving', () => {
  const summary = emergencySummary(
    {
      ...useTracker.getState().data,
      holdings: [{ ...fd, name: 'बैंक' }],
      policies: [],
      loans: [],
      emergencyNotes: [],
    },
    null,
    localDate(),
  );
  expect(unprintable(emergencySections(summary))).toEqual(['बैंक']);
  expect(unprintable([], 'Zoë’s locker – ₹500')).toEqual([]);
});
