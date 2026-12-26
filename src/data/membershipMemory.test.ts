import { afterEach, expect, test } from 'vitest';
import { invitationOrOffline, rememberMembership } from './membershipMemory';

const failing = (code: string) => () =>
  Promise.reject(Object.assign(new Error('Failed to get document.'), { code }));

afterEach(() => localStorage.clear());

test('gives the invitation when it can be read', async () => {
  expect(await invitationOrOffline('asha', () => Promise.resolve('invite'))).toBe('invite');
});

test('an owner with no connection has no invitation, rather than an error', async () => {
  rememberMembership('asha', false);
  expect(await invitationOrOffline('asha', failing('unavailable'))).toBeUndefined();
});

test('a family member with no connection is never taken for an owner', async () => {
  rememberMembership('bela', true);
  await expect(invitationOrOffline('bela', failing('unavailable'))).rejects.toThrow();
  expect(await invitationOrOffline('asha', failing('unavailable'))).toBeUndefined();
});

test('any other failure is still a failure', async () => {
  await expect(invitationOrOffline('asha', failing('permission-denied'))).rejects.toThrow();
});
