import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { App } from './App';
import { createMemoryRepository } from './data/memoryRepository';
import { useTracker } from './store/tracker';

/** Opening the app with Firebase replaced: what loads, in what order, and what is shown. */

type User = { uid: string; email: string; displayName: string } | null;
const fake = vi.hoisted(() => ({
  onUser: null as ((user: unknown) => void) | null,
  resolveMembership: vi.fn(),
  openVault: vi.fn(),
  loadedDatabase: false,
}));

vi.mock('./data/firebaseAuth', () => ({
  watchUser: (onChange: (user: unknown) => void) => {
    fake.onUser = onChange;
    return () => undefined;
  },
  signIn: vi.fn(async () => undefined),
}));
vi.mock('./data/firebase', () => {
  fake.loadedDatabase = true;
  return {
    resolveMembership: fake.resolveMembership,
    openVault: fake.openVault,
    onMembershipRemoved: () => () => undefined,
    createFirestoreRepository: () => createMemoryRepository(),
    signOutUser: vi.fn(async () => undefined),
    sendErrorReport: vi.fn(async () => undefined),
    familyAccess: vi.fn(),
  };
});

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

const asha: User = { uid: 'asha', email: 'asha@example.test', displayName: 'Asha' };
const setUser = (user: User) => act(async () => fake.onUser?.(user));

beforeEach(() => {
  fake.onUser = null;
  fake.resolveMembership.mockReset().mockResolvedValue({ householdId: 'asha', role: 'owner' });
  fake.openVault
    .mockReset()
    .mockResolvedValue({ access: { status: 'open', codec: {}, tools: undefined } });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  useTracker.setState({ profile: null, tourOpen: false, toast: null });
});

// First, so the database hasn't been loaded by another test.
test('signing in is offered without waiting for the database', async () => {
  render(<App />);
  await waitFor(() => expect(fake.onUser).not.toBeNull());
  expect(fake.loadedDatabase).toBe(false);
  await setUser(null);
  expect(await screen.findByRole('button', { name: /Continue with Google/ })).toBeDefined();
});

test('someone signed in goes straight to their tracker', async () => {
  render(<App />);
  await waitFor(() => expect(fake.onUser).not.toBeNull());
  await setUser(asha);
  expect(await screen.findByRole('banner', {}, { timeout: 5000 })).toBeDefined();
  expect(screen.queryByRole('button', { name: /Continue with Google/ })).toBeNull();
});

test('signing out while it opens leaves the tracker closed', async () => {
  let open: ((opened: unknown) => void) | undefined;
  fake.openVault.mockReturnValue(new Promise((resolve) => (open = resolve)));
  render(<App />);
  await waitFor(() => expect(fake.onUser).not.toBeNull());
  await setUser(asha);
  await waitFor(() => expect(fake.openVault).toHaveBeenCalled());
  await setUser(null);
  await act(async () => open?.({ access: { status: 'open', codec: {}, tools: undefined } }));
  expect(await screen.findByRole('button', { name: /Continue with Google/ })).toBeDefined();
  expect(screen.queryByRole('banner')).toBeNull();
});

test('a tracker that cannot be opened says so', async () => {
  fake.resolveMembership.mockRejectedValue(new Error('No answer from the server.'));
  render(<App />);
  await waitFor(() => expect(fake.onUser).not.toBeNull());
  await setUser(asha);
  expect(await screen.findByText('No answer from the server.')).toBeDefined();
});
