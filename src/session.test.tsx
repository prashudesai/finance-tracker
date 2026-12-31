import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { App } from './App';
import { createMemoryRepository } from './data/memoryRepository';
import { useTracker } from './store/tracker';

/** Opening the app with Firebase replaced: what loads, in what order, and what is shown. */

type User = { uid: string; email: string; displayName: string } | null;
const fake = vi.hoisted(() => ({
  onUser: null as ((user: unknown) => void) | null,
  resolveMembership: vi.fn(),
  openVault: vi.fn(),
  keysOnDevice: vi.fn(),
  copyIsCurrent: vi.fn(),
  createRepository: vi.fn(),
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
    askForKeys: () => ({ asked: 'server' }),
    keysOnDevice: fake.keysOnDevice,
    readsFromDevice: () => ({ asked: 'device' }),
    copyIsCurrent: fake.copyIsCurrent,
    createFirestoreRepository: fake.createRepository,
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
  fake.keysOnDevice.mockReset().mockResolvedValue(null);
  fake.copyIsCurrent.mockReset().mockResolvedValue(true);
  fake.createRepository.mockReset().mockImplementation(() => createMemoryRepository());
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

describe('opening with the keys on this device', () => {
  const copy = { keyring: {}, keys: {}, passkey: null };
  /** How each opening was asked for: whose household, and whose copy of the keys. */
  const openings = () =>
    fake.openVault.mock.calls.map(([, membership, reads]) => [membership.householdId, reads.asked]);
  /** What saves wait for in the latest repository, once it settles. */
  const savesAllowed = () =>
    Promise.resolve(fake.createRepository.mock.lastCall?.[2]).then(
      () => true,
      () => false,
    );
  const signedIn = async () => {
    render(<App />);
    await waitFor(() => expect(fake.onUser).not.toBeNull());
    await setUser(asha);
  };

  beforeEach(() => void fake.keysOnDevice.mockResolvedValue(copy));

  test('the owner sees their tracker before the server answers, but saves wait', async () => {
    let answer: ((membership: unknown) => void) | undefined;
    fake.resolveMembership.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await signedIn();
    expect(await screen.findByRole('banner', {}, { timeout: 5000 })).toBeDefined();
    expect(openings()).toEqual([['asha', 'device']]);
    let allowed: boolean | undefined;
    void savesAllowed().then((result) => (allowed = result));
    await act(async () => new Promise((resolve) => setTimeout(resolve, 30)));
    expect(allowed).toBeUndefined();

    await act(async () => answer?.({ householdId: 'asha', role: 'owner' }));
    expect(await savesAllowed()).toBe(true);
    // It carries on as it was, rather than opening again.
    expect(openings()).toHaveLength(1);
    expect(screen.getByRole('banner')).toBeDefined();
  });

  test('keys changed on another device open it again from the server, saving nothing', async () => {
    fake.copyIsCurrent.mockResolvedValue(false);
    await signedIn();
    await waitFor(() =>
      expect(openings()).toEqual([
        ['asha', 'device'],
        ['asha', 'server'],
      ]),
    );
    const [first, second] = fake.createRepository.mock.calls;
    await expect(first?.[2]).rejects.toThrow('changed on another device');
    expect(second?.[2]).toBeUndefined();
    expect(await screen.findByRole('banner')).toBeDefined();
    // The copy on the device isn't tried a second time.
    expect(fake.keysOnDevice).toHaveBeenCalledTimes(1);
  });

  test('someone who has since joined a family moves to that tracker', async () => {
    fake.resolveMembership.mockResolvedValue({ householdId: 'family', role: 'editor' });
    await signedIn();
    await waitFor(() =>
      expect(openings()).toEqual([
        ['asha', 'device'],
        ['family', 'server'],
      ]),
    );
    await expect(fake.createRepository.mock.calls[0]?.[2]).rejects.toThrow();
    expect(fake.copyIsCurrent).not.toHaveBeenCalled();
    expect(await screen.findByRole('banner')).toBeDefined();
    expect(localStorage.getItem('finance-family-member:asha')).toBe('family');
  });

  test('a copy that will not open falls back to the server', async () => {
    fake.openVault.mockRejectedValueOnce(new Error('Could not be unlocked.'));
    await signedIn();
    expect(await screen.findByRole('banner', {}, { timeout: 5000 })).toBeDefined();
    expect(openings()).toEqual([
      ['asha', 'device'],
      ['asha', 'server'],
    ]);
  });

  test('a server that refuses still ends in its message, not an open tracker', async () => {
    fake.resolveMembership.mockRejectedValue(new Error('No answer from the server.'));
    await signedIn();
    expect(await screen.findByText('No answer from the server.')).toBeDefined();
    expect(screen.queryByRole('banner')).toBeNull();
  });
});
