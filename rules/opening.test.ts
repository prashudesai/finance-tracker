import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  disableNetwork,
  doc,
  enableNetwork,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
  type Firestore,
} from 'firebase/firestore';
import { deleteHousehold, deleteKeyring } from '../src/data/deleteData';
import { firestoreRepository } from '../src/data/firestoreRepository';
import { rememberMembership } from '../src/data/membershipMemory';
import {
  askServer,
  copyIsCurrent,
  deviceCopy,
  keyringDoc,
  memberKeyDoc,
  readsFrom,
} from '../src/data/opening';
import { startVault } from '../src/data/vault';
import type { VaultReads } from '../src/data/vaultTypes';

/** Opening with the keys kept on a device, against the real rules and database. */

const PASS = 'correct horse battery';
const income = {
  id: 'salary',
  date: '2026-03-01',
  member: 'Alex Morgan',
  source: 'Secret Employer',
  amount: 123_456,
};

// Node has no device storage, so this stands in for it.
const device = vi.hoisted(() => ({ key: null as unknown, passkey: null as string | null }));
vi.mock('../src/data/deviceKey', () => ({
  rememberOnDevice: async (_: string, key: unknown) => void (device.key = key),
  recallFromDevice: async () => device.key,
  forgetOnDevice: async () => void Object.assign(device, { key: null, passkey: null }),
  devicePasskey: (_: string, value?: string | null) => {
    if (value !== undefined) device.passkey = value;
    return device.passkey;
  },
}));

let env: RulesTestEnvironment;
const stops: (() => void)[] = [];
const login = (uid = 'owner', email = `${uid}@example.com`) =>
  env
    .authenticatedContext(uid, { email, email_verified: true })
    .firestore() as unknown as Firestore;
const raw = (run: (db: Firestore) => Promise<unknown>) =>
  env.withSecurityRulesDisabled(async (context) => {
    await run(context.firestore() as unknown as Firestore);
  });

const start = (db: Firestore, reads?: VaultReads) =>
  startVault(
    db,
    { uid: 'owner', email: 'owner@example.com' },
    { householdId: 'owner', role: 'owner' },
    reads,
  );

async function open(db: Firestore, reads?: VaultReads) {
  const started = await start(db, reads);
  if (!('access' in started) || started.access.status !== 'open') throw new Error('Did not open');
  return started.access;
}

/** A device that has set up a tracker with one record, and kept its keys as a phone would. */
async function setUp() {
  const db = login();
  const started = await start(db);
  if (!('gate' in started)) throw new Error('Expected setup');
  const access = await (await started.gate.create(PASS)).enter();
  if (access.status !== 'open') throw new Error('Did not open');
  await firestoreRepository(db, 'owner', access.codec).commit([
    { type: 'set', collection: 'income', id: income.id, value: income },
  ]);
  await keep(db);
  return { db, access };
}

/** Node's cache forgets what nobody is watching. A phone's doesn't. */
const keep = (db: Firestore) =>
  Promise.all(
    [keyringDoc(db, 'owner'), memberKeyDoc(db, 'owner', 'owner')].map(
      (ref) =>
        new Promise<void>((done, fail) => {
          stops.push(onSnapshot(ref, (found) => found.exists() && done(), fail));
        }),
    ),
  );

const rowsOf = (db: Firestore, codec: Parameters<typeof firestoreRepository>[2]) =>
  new Promise<unknown[]>((done, fail) => {
    stops.push(firestoreRepository(db, 'owner', codec).subscribe('income', done, fail));
  });

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-finance-opening',
    firestore: { rules: readFileSync(resolve(__dirname, '../firestore.rules'), 'utf8') },
  });
});
afterAll(() => env.cleanup());
beforeEach(async () => {
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, value: string) => void kept.set(name, value),
    removeItem: (name: string) => void kept.delete(name),
  });
  Object.assign(device, { key: null, passkey: null });
  await env.clearFirestore();
});
afterEach(() => {
  stops.splice(0).forEach((stop) => stop());
  vi.unstubAllGlobals();
});

test('the device copy opens the tracker with no connection, and is confirmed by the server', async () => {
  const { db } = await setUp();
  await disableNetwork(db);
  const copy = await deviceCopy(db, 'owner');
  if (!copy) throw new Error('Expected a copy');
  const { codec } = await open(db, readsFrom('owner', copy));
  await enableNetwork(db);
  expect(await rowsOf(db, codec)).toEqual([income]);
  expect(await copyIsCurrent(copy, askServer(db, 'owner', 'owner@example.com'))).toBe(true);
});

test('a family member, a new device and a signed-out one all wait for the server', async () => {
  const { db } = await setUp();
  expect(await deviceCopy(db, 'owner')).not.toBeNull();
  // Nothing was ever read here.
  expect(await deviceCopy(login(), 'owner')).toBeNull();
  const { key } = device;
  device.key = null;
  expect(await deviceCopy(db, 'owner')).toBeNull();
  device.key = key;
  rememberMembership('owner', 'someone-else');
  expect(await deviceCopy(db, 'owner')).toBeNull();
});

test('a changed passphrase keeps the copy, and new household keys do not', async () => {
  const { db, access } = await setUp();
  const copy = await deviceCopy(db, 'owner');
  if (!copy) throw new Error('Expected a copy');
  const current = () => copyIsCurrent(copy, askServer(login(), 'owner'));
  await access.tools.changePassphrase(PASS, 'a different passphrase');
  expect(await current()).toBe(true);
  // Removing a member locks everything again with a new key.
  await access.owner?.removeMember('member@example.com');
  expect(await current()).toBe(false);
});

test('starting over on another device is noticed', async () => {
  const { db } = await setUp();
  const copy = await deviceCopy(db, 'owner');
  if (!copy) throw new Error('Expected a copy');
  const current = () => copyIsCurrent(copy, askServer(login(), 'owner'));
  await raw(async (admin) => {
    await deleteHousehold(admin, 'owner');
    await deleteKeyring(admin, 'owner');
  });
  expect(await current()).toBe(false);
  device.key = null;
  const again = await start(login());
  if (!('gate' in again)) throw new Error('Expected setup');
  await (await again.gate.create('a second passphrase')).enter();
  expect(await current()).toBe(false);
});

test('Face ID turned off elsewhere is noticed, and another device adding its own is not', async () => {
  const { db } = await setUp();
  const mine = { id: 'mine', salt: 's', iv: 'i', c: 'c' };
  await updateDoc(keyringDoc(db, 'owner'), { passkeys: [mine] });
  device.passkey = 'mine';
  device.key = null;
  const copy = await deviceCopy(db, 'owner');
  if (!copy) throw new Error('Expected a copy');
  const current = () => copyIsCurrent(copy, askServer(login(), 'owner'));
  await updateDoc(keyringDoc(login(), 'owner'), { passkeys: [{ ...mine, id: 'laptop' }, mine] });
  expect(await current()).toBe(true);
  await updateDoc(keyringDoc(login(), 'owner'), { passkeys: [{ ...mine, id: 'laptop' }] });
  expect(await current()).toBe(false);
  // Its own copy catches up, and then no longer offers a passkey that's gone.
  await vi.waitFor(async () => expect(await deviceCopy(db, 'owner')).toBeNull());
});

test('nothing is saved until the keys are confirmed, and never if they changed', async () => {
  const { db, access } = await setUp();
  const saved = async () => (await getDocs(collection(login(), 'households/owner/expenses'))).size;
  const expense = {
    type: 'set' as const,
    collection: 'expenses' as const,
    id: 'tea',
    value: { id: 'tea', date: '2026-03-02', category: 'Groceries', subcategory: '', amount: 20 },
  };
  let confirm: (() => void) | undefined;
  const waiting = new Promise<void>((done) => (confirm = done));
  const saving = firestoreRepository(db, 'owner', access.codec, waiting).commit([expense]);
  await new Promise((done) => setTimeout(done, 150));
  expect(await saved()).toBe(0);
  confirm?.();
  await saving;
  expect(await saved()).toBe(1);

  const changed = Promise.reject(new Error('Your tracker changed.'));
  const refused = firestoreRepository(db, 'owner', access.codec, changed);
  await expect(refused.commit([{ ...expense, id: 'more' }])).rejects.toThrow('changed');
  await expect(
    refused.commit([{ type: 'delete', collection: 'expenses', id: 'tea' }]),
  ).rejects.toThrow('changed');
  expect(await saved()).toBe(1);
});

test('a member’s keys are asked for with their invitation, and refused once removed', async () => {
  const { access } = await setUp();
  await raw((admin) =>
    setDoc(doc(admin, 'memberships/member@example.com'), {
      householdId: 'owner',
      role: 'editor',
      accepted: true,
    }),
  );
  const mine = await askServer(login('member'), 'member', 'member@example.com');
  expect(mine.householdId).toBe('member');
  expect((await mine.invitation)?.data()?.householdId).toBe('owner');
  // Keys read for the wrong household are never used.
  device.key = null;
  const joined = await startVault(
    login('member'),
    { uid: 'member', email: 'member@example.com' },
    { householdId: 'owner', role: 'editor' },
    mine,
  );
  if (!('gate' in joined)) throw new Error('Expected setup');
  const waiting = await (await joined.gate.create(PASS)).enter();
  if (waiting.status !== 'waiting') throw new Error('Should wait for the owner');
  const [request] = (await access.owner?.requests()) ?? [];
  if (request) await access.owner?.approve(request);
  rememberMembership('member', 'owner');
  const next = askServer(login('member'), 'member', 'member@example.com');
  expect(next.householdId).toBe('owner');
  expect((await next.keys)?.email).toBe('member@example.com');

  await raw((admin) => deleteDoc(doc(admin, 'memberships/member@example.com')));
  const after = askServer(login('member'), 'member', 'member@example.com');
  expect((await after.invitation)?.exists()).toBe(false);
  await expect(after.keys).rejects.toThrow();
});

test('an owner who joins another tracker isn’t let in with their own household’s keys', async () => {
  const { db } = await setUp();
  await raw((admin) =>
    setDoc(doc(admin, 'memberships/owner@example.com'), {
      householdId: 'family',
      role: 'editor',
      accepted: true,
    }),
  );
  const answers = askServer(db, 'owner', 'owner@example.com');
  expect(answers.householdId).toBe('owner');
  const joined = await startVault(
    db,
    { uid: 'owner', email: 'owner@example.com' },
    { householdId: 'family', role: 'editor' },
    answers,
  );
  // This device still holds their key, so it asks the family's owner straight away.
  expect(joined).toMatchObject({ access: { status: 'waiting' } });
});
