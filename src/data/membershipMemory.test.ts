import { afterEach, expect, test } from 'vitest';
import {
  invitationOrOffline,
  knownMember,
  memberHousehold,
  rememberMembership,
} from './membershipMemory';

const failing = (code: string) => () =>
  Promise.reject(Object.assign(new Error('Failed to get document.'), { code }));

afterEach(() => localStorage.clear());

test('gives the invitation when it can be read', async () => {
  expect(await invitationOrOffline('asha', () => Promise.resolve('invite'))).toBe('invite');
});

test('an owner with no connection has no invitation, rather than an error', async () => {
  rememberMembership('asha', null);
  expect(await invitationOrOffline('asha', failing('unavailable'))).toBeUndefined();
});

test('a family member with no connection is never taken for an owner', async () => {
  rememberMembership('bela', 'asha');
  await expect(invitationOrOffline('bela', failing('unavailable'))).rejects.toThrow();
  expect(await invitationOrOffline('asha', failing('unavailable'))).toBeUndefined();
});

test('any other failure is still a failure', async () => {
  await expect(invitationOrOffline('asha', failing('permission-denied'))).rejects.toThrow();
});

test('remembers whose household a member belongs to, until they leave it', () => {
  expect(rememberMembership('bela', 'asha')).toBe(false);
  expect(knownMember('bela')).toBe(true);
  expect(memberHousehold('bela')).toBe('asha');
  expect(rememberMembership('bela', null)).toBe(true);
  expect(knownMember('bela')).toBe(false);
  expect(memberHousehold('bela')).toBeNull();
});

test('a note from an earlier version still marks a member, without their household', () => {
  localStorage.setItem('finance-family-member:bela', '1');
  expect(knownMember('bela')).toBe(true);
  expect(memberHousehold('bela')).toBeNull();
});
