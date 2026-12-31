import {
  doc,
  type DocumentData,
  type DocumentReference,
  type DocumentSnapshot,
  type Firestore,
  getDoc,
  getDocFromCache,
} from 'firebase/firestore';
import type { Keyring } from './crypto';
import { devicePasskey, recallFromDevice } from './deviceKey';
import { knownMember, memberHousehold } from './membershipMemory';
import type { MemberKey, VaultReads } from './vaultTypes';

/**
 * What opening a tracker needs to know: any invitation, the person's locked key and their
 * household's locked keys. The server is asked for all three at once. An owner who has opened
 * their tracker on this device before doesn't wait for the answers: it opens with the copy kept
 * here, and `copyIsCurrent` checks it afterwards. Nothing is saved until it has.
 */

export const keyringDoc = (db: Firestore, uid: string) => doc(db, 'keyrings', uid);
export const memberKeyDoc = (db: Firestore, householdId: string, uid: string) =>
  doc(db, 'households', householdId, 'keys', uid);

/** An answer nobody may end up needing, so failing isn't reported unless it's waited for. */
function ahead<Answer>(answer: Promise<Answer>) {
  answer.catch(() => undefined);
  return answer;
}

export interface ServerAnswers extends VaultReads {
  invitation: Promise<DocumentSnapshot> | null;
}

export function askServer(db: Firestore, uid: string, email?: string): ServerAnswers {
  // A family member's household is remembered from their last visit. Otherwise it's their own.
  const householdId = knownMember(uid) ? memberHousehold(uid) : uid;
  const read = async (ref: DocumentReference) => (await getDoc(ref)).data();
  return {
    invitation: email ? ahead(getDoc(doc(db, 'memberships', email))) : null,
    householdId,
    keyring: ahead(read(keyringDoc(db, uid)) as Promise<Keyring | undefined>),
    keys: householdId
      ? ahead(read(memberKeyDoc(db, householdId, uid)) as Promise<MemberKey | undefined>)
      : null,
    onDevice: false,
  };
}

export interface DeviceCopy {
  keyring: Keyring;
  keys: MemberKey;
  /** The passkey this device unlocks with, or null when it keeps the key itself. */
  passkey: string | null;
}

const passkeyOf = (keyring: Keyring | undefined, id: string | null) =>
  id === null ? undefined : keyring?.passkeys?.find((row) => row.id === id);

/**
 * The owner's keys as this device last saw them, still locked. Null for a family member, whose
 * access has to be checked first, and for a device that can't unlock them by itself.
 */
export async function deviceCopy(db: Firestore, uid: string): Promise<DeviceCopy | null> {
  if (knownMember(uid)) return null;
  const passkey = devicePasskey(uid);
  if (passkey === null && !(await recallFromDevice(uid))) return null;
  const read = (ref: DocumentReference): Promise<DocumentData | undefined> =>
    getDocFromCache(ref).then(
      (found) => found.data(),
      () => undefined,
    );
  const [keyring, keys] = (await Promise.all([
    read(keyringDoc(db, uid)),
    read(memberKeyDoc(db, uid, uid)),
  ])) as [Keyring | undefined, MemberKey | undefined];
  if (!keyring || !keys) return null;
  if (passkey !== null && !passkeyOf(keyring, passkey)) return null;
  return { keyring, keys, passkey };
}

export const readsFrom = (uid: string, { keyring, keys }: DeviceCopy): VaultReads => ({
  householdId: uid,
  keyring: Promise.resolve(keyring),
  keys: Promise.resolve(keys),
  onDevice: true,
});

/** The same fields in the same order, however the database listed them. */
const inOrder = (value: unknown) =>
  JSON.stringify(value ?? null, (_, inner: unknown) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner,
  );
const same = (one: unknown, other: unknown) => inOrder(one) === inOrder(other);

/**
 * Whether the server still has the keys this device opened with. They change when a family
 * member is removed on another device, and when someone starts over. A passphrase changed
 * elsewhere doesn't matter here, but this device's Face ID being turned off does.
 */
export async function copyIsCurrent(
  copy: DeviceCopy,
  answers: Pick<ServerAnswers, 'keyring' | 'keys'>,
) {
  const [keyring, keys] = await Promise.all([answers.keyring, answers.keys]);
  return (
    keyring !== undefined &&
    same(keyring.publicKey, copy.keyring.publicKey) &&
    same(passkeyOf(keyring, copy.passkey), passkeyOf(copy.keyring, copy.passkey)) &&
    same(keys, copy.keys)
  );
}
