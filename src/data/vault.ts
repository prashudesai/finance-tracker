import {
  collection,
  deleteDoc,
  doc,
  type Firestore,
  getDoc,
  getDocFromServer,
  getDocs,
  getDocsFromServer,
  limit,
  onSnapshot,
  query,
  type QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
  type Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { PRIVACY_VERSION } from '../domain/privacy';
import {
  createCodec,
  createDevicePair,
  createHouseholdSecret,
  createKeyring,
  type HouseholdSecret,
  importPrivateKey,
  type Keyring,
  type LockedHouseholdSecret,
  lockForDevice,
  lockForMember,
  lockWithPasskey,
  openForDevice,
  openForMember,
  type RecordCodec,
  safetyCode,
  type SealedRecord,
  unlockWithPasskey,
  unlockWithPassphrase,
  unlockWithRecoveryCode,
  withNewDataKey,
  withNewPassphrase,
  withNewRecoveryCode,
} from './crypto';
import { BATCH_SIZE, deleteHousehold, deleteKeyring } from './deleteData';
import { devicePasskey, forgetOnDevice, recallFromDevice, rememberOnDevice } from './deviceKey';
import { deviceName } from './deviceName';
import { createPasskey, passkeysAvailable, usePasskey } from './passkey';
import { COLLECTION_NAMES } from './repository';
import { keyringDoc as keyringOf, memberKeyDoc } from './opening';
import type {
  MemberKey,
  OwnerTools,
  VaultAccess,
  VaultGate,
  VaultMembership,
  VaultReads,
  VaultTools,
  VaultUser,
} from './vaultTypes';

const DEVICE_REQUEST_LIFE_MS = 10 * 60 * 1000;

interface StoredDeviceRequest {
  publicKey: JsonWebKey;
  device: string;
  at: Timestamp | null;
  status?: 'approved' | 'denied';
  locked?: LockedHouseholdSecret;
}

const requestExpired = ({ at }: StoredDeviceRequest) =>
  at !== null && at.toMillis() < Date.now() - DEVICE_REQUEST_LIFE_MS;

/** Calls `onRemoved` once the server confirms this person's membership has gone. */
export function watchMembership(db: Firestore, email: string, onRemoved: () => void) {
  return onSnapshot(
    doc(db, 'memberships', email),
    (snapshot) => {
      if (!snapshot.exists() && !snapshot.metadata.fromCache) onRemoved();
    },
    () => undefined,
  );
}

/** Sets up one person's encrypted access to one household, starting from any `reads` given. */
export async function startVault(
  db: Firestore,
  user: VaultUser,
  { householdId, role }: VaultMembership,
  reads?: VaultReads,
): Promise<{ access: VaultAccess } | { gate: VaultGate }> {
  const owner = role === 'owner';
  const keyringDoc = keyringOf(db, user.uid);
  const memberDoc = (uid: string) => memberKeyDoc(db, householdId, uid);
  const requestDoc = (uid: string) => doc(db, 'households', householdId, 'requests', uid);
  const deviceArea = collection(keyringDoc, 'deviceRequests');

  const readKeyring = async () => (await getDoc(keyringDoc)).data() as Keyring | undefined;

  const shareWith = async (
    uid: string,
    email: string,
    publicKey: JsonWebKey,
    s: HouseholdSecret,
  ) => {
    const value: MemberKey = {
      email,
      publicKey,
      locked: await lockForMember(s, publicKey, householdId, uid),
    };
    await setDoc(memberDoc(uid), value);
  };

  const readKeys = async (read = getDoc) =>
    (await read(memberDoc(user.uid))).data() as MemberKey | undefined;
  const readsKeys = reads?.householdId === householdId ? reads.keys : null;

  const openOwnKeys = async (privateKey: CryptoKey, reading: Promise<MemberKey | undefined>) => {
    const stored = await reading;
    if (!stored) return null;
    return openForMember(stored.locked, privateKey, householdId, user.uid);
  };

  /** A lost keys document must not lead to new keys that orphan existing records. */
  const hasEncryptedRecords = async () => {
    for (const name of COLLECTION_NAMES) {
      const found = await getDocsFromServer(
        query(collection(db, 'households', householdId, name), where('k', '>=', 1), limit(1)),
      );
      if (!found.empty) return true;
    }
    return false;
  };

  const rotate = async (secret: HouseholdSecret, codec: RecordCodec, leaving: string) => {
    const next = withNewDataKey(secret);
    const members = await getDocsFromServer(collection(db, 'households', householdId, 'keys'));
    for (const member of members.docs) {
      const { email, publicKey } = member.data() as MemberKey;
      if (email === leaving) await deleteDoc(member.ref);
      else await shareWith(member.id, email, publicKey, next);
    }
    const rewriter = createCodec(householdId, next, () => Promise.resolve(next));
    for (const name of COLLECTION_NAMES) {
      const rows = await getDocsFromServer(collection(db, 'households', householdId, name));
      const stale = rows.docs.filter((row) => {
        const stored = row.data() as Partial<SealedRecord>;
        return stored.c !== undefined && stored.k !== next.current;
      });
      for (let start = 0; start < stale.length; start += BATCH_SIZE) {
        const batch = writeBatch(db);
        for (const row of stale.slice(start, start + BATCH_SIZE)) {
          // A damaged record can't be read by anyone, so it mustn't stop a removal.
          const value = await codec
            .open(name, row.id, row.data() as SealedRecord)
            .catch(() => null);
          if (value) batch.set(row.ref, await rewriter.seal(name, row.id, value as object));
        }
        await batch.commit();
      }
    }
  };

  const ownerTools = (
    privateKey: CryptoKey,
    start: HouseholdSecret,
    codec: RecordCodec,
  ): OwnerTools => {
    // Asked of the server each time: a removal that stopped partway has already shared a newer
    // key, and records locked with it would be lost if that key were ever replaced.
    const latest = async () => (await openOwnKeys(privateKey, readKeys(getDocFromServer))) ?? start;
    const requestArea = collection(db, 'households', householdId, 'requests');
    const toRequests = (rows: QueryDocumentSnapshot[]) =>
      Promise.all(
        rows.map(async (row) => {
          const { email, publicKey } = row.data() as { email: string; publicKey: JsonWebKey };
          return { uid: row.id, email, code: await safetyCode(householdId, publicKey) };
        }),
      );
    return {
      requests: async () => toRequests((await getDocs(requestArea)).docs),
      watchRequests(onChange) {
        let newest = 0;
        return onSnapshot(requestArea, (snapshot) => {
          newest += 1;
          const version = newest;
          void toRequests(snapshot.docs).then((requests) => {
            if (version === newest) onChange(requests);
          });
        });
      },
      deny: ({ uid }) => deleteDoc(requestDoc(uid)),
      async approve({ uid, email, code }) {
        const stored = (await getDocFromServer(requestDoc(uid))).data() as
          { publicKey: JsonWebKey } | undefined;
        if (!stored || (await safetyCode(householdId, stored.publicKey)) !== code) {
          throw new Error('This request changed. Check the code with them again.');
        }
        await shareWith(uid, email, stored.publicKey, await latest());
        await deleteDoc(requestDoc(uid));
      },
      async removeMember(email) {
        await rotate(await latest(), codec, email);
        const waiting = await getDocs(
          query(collection(db, 'households', householdId, 'requests'), where('email', '==', email)),
        );
        await Promise.all(waiting.docs.map((row) => deleteDoc(row.ref)));
      },
    };
  };

  const unlockWithSavedPasskey = async (keyring: Keyring) => {
    const entries = keyring.passkeys ?? [];
    const { id, secret } = await usePasskey(entries);
    const entry = entries.find((row) => row.id === id);
    if (!entry) throw new Error('This device could not unlock the tracker.');
    return { entry, pkcs8: await unlockWithPasskey(entry, secret) };
  };

  const addPasskey = async (keyring: Keyring, pkcs8: Uint8Array) => {
    const locked = await lockWithPasskey(pkcs8, await createPasskey(user));
    await setDoc(keyringDoc, { ...keyring, passkeys: [...(keyring.passkeys ?? []), locked] });
    await forgetOnDevice(user.uid);
    devicePasskey(user.uid, locked.id);
  };

  const tools = (): VaultTools => {
    const currentKeyring = async () => {
      const keyring = await readKeyring();
      if (!keyring) throw new Error('Your key could not be found.');
      return keyring;
    };
    const unlockCurrent = async (keyring: Keyring, passphrase: string) => {
      try {
        return await unlockWithPassphrase(keyring, passphrase);
      } catch {
        throw new Error('That passphrase is not correct.');
      }
    };
    return {
      async changePassphrase(current, next) {
        const keyring = await currentKeyring();
        const pkcs8 = await unlockCurrent(keyring, current);
        await setDoc(keyringDoc, await withNewPassphrase(keyring, pkcs8, next));
      },
      async newRecoveryCode(passphrase) {
        const keyring = await currentKeyring();
        const pkcs8 = await unlockCurrent(keyring, passphrase);
        const renewed = await withNewRecoveryCode(keyring, pkcs8);
        await setDoc(keyringDoc, renewed.keyring);
        return renewed.recoveryCode;
      },
      forgetDevice: () => forgetOnDevice(user.uid),
      watchDevices(onChange) {
        let newest = 0;
        return onSnapshot(
          deviceArea,
          (snapshot) => {
            newest += 1;
            const version = newest;
            const rows = snapshot.docs.map((row) => ({
              row,
              stored: row.data() as StoredDeviceRequest,
            }));
            // A device that closed mid-request can't withdraw it, so saved devices tidy up.
            for (const { row, stored } of rows) {
              if (requestExpired(stored)) void deleteDoc(row.ref).catch(() => undefined);
            }
            const open = rows.filter(
              ({ stored }) => stored.at && !stored.status && !requestExpired(stored),
            );
            void Promise.all(
              open.map(async ({ row, stored }) => ({
                id: row.id,
                device: stored.device,
                code: await safetyCode(user.uid, stored.publicKey),
              })),
            ).then((requests) => {
              if (version === newest) onChange(requests);
            });
          },
          () => undefined,
        );
      },
      async approveDevice({ id, code }, passphrase) {
        const stored = (await getDocFromServer(doc(deviceArea, id))).data() as
          StoredDeviceRequest | undefined;
        if (
          !stored ||
          stored.status ||
          requestExpired(stored) ||
          (await safetyCode(user.uid, stored.publicKey)) !== code
        ) {
          throw new Error('This request has ended. Try again on the new device.');
        }
        const keyring = await currentKeyring();
        const pkcs8 =
          passphrase === undefined
            ? (await unlockWithSavedPasskey(keyring)).pkcs8
            : await unlockCurrent(keyring, passphrase);
        await updateDoc(doc(deviceArea, id), {
          status: 'approved',
          locked: await lockForDevice(pkcs8, stored.publicKey, user.uid),
        });
      },
      denyDevice: ({ id }) => updateDoc(doc(deviceArea, id), { status: 'denied' }),
      passkey: {
        available: passkeysAvailable,
        enabled: () => devicePasskey(user.uid) !== null,
        async enable(passphrase) {
          const keyring = await currentKeyring();
          await addPasskey(keyring, await unlockCurrent(keyring, passphrase));
        },
        async disable() {
          const keyring = await currentKeyring();
          // Other devices keep theirs. Devices set up before this hold no id, so all go.
          const mine = devicePasskey(user.uid);
          const passkeys = (keyring.passkeys ?? []).filter(({ id }) => id !== mine);
          const known = passkeys.length < (keyring.passkeys ?? []).length;
          await setDoc(keyringDoc, { ...keyring, passkeys: known ? passkeys : [] });
          await forgetOnDevice(user.uid);
        },
      },
    };
  };

  const enter = async (
    privateKey: CryptoKey,
    publicKey: JsonWebKey,
    keys = readKeys(),
  ): Promise<VaultAccess> => {
    let secret = await openOwnKeys(privateKey, keys).catch(() => {
      throw new Error('You no longer have access. Ask the owner for a new invite.');
    });
    if (!secret) {
      if (owner) {
        const encrypted = await hasEncryptedRecords().catch(() => {
          throw new Error('Connect to the internet to finish setting up.');
        });
        if (encrypted) {
          throw new Error('The keys for this tracker are missing, so it cannot be opened.');
        }
        secret = createHouseholdSecret();
        await shareWith(user.uid, user.email, publicKey, secret);
      } else {
        await setDoc(requestDoc(user.uid), { email: user.email, publicKey }).catch(() => {
          throw new Error('You no longer have access. Ask the owner for a new invite.');
        });
        return {
          status: 'waiting',
          code: await safetyCode(householdId, publicKey),
          retry: () => enter(privateKey, publicKey),
          watch: (onOpen) =>
            onSnapshot(
              memberDoc(user.uid),
              (snapshot) => {
                if (!snapshot.exists()) return;
                // "Check again" stays available if this can't finish.
                void enter(privateKey, publicKey).then(onOpen, () => undefined);
              },
              () => undefined,
            ),
        };
      }
    }
    const codec = createCodec(householdId, secret, async () => {
      const next = await openOwnKeys(privateKey, readKeys(getDocFromServer));
      if (!next) throw new Error('Your access to this tracker has ended.');
      return next;
    });
    return {
      status: 'open',
      codec,
      tools: tools(),
      ...(owner ? { owner: ownerTools(privateKey, secret, codec) } : {}),
    };
  };

  const enterWith = async (
    pkcs8: Uint8Array,
    keyring: Keyring,
    keys?: Promise<MemberKey | undefined>,
  ) => {
    const privateKey = await importPrivateKey(pkcs8);
    if (devicePasskey(user.uid) === null) await rememberOnDevice(user.uid, privateKey);
    return enter(privateKey, keyring.publicKey, keys);
  };

  const keyring = await (reads?.keyring ?? readKeyring());
  const mine = devicePasskey(user.uid);
  if (keyring && mine !== null && !keyring.passkeys?.some(({ id }) => id === mine)) {
    devicePasskey(user.uid, null);
  }
  const remembered = keyring ? await recallFromDevice(user.uid) : null;
  if (keyring && remembered) {
    return { access: await enter(remembered, keyring.publicKey, readsKeys ?? readKeys()) };
  }

  const canUsePasskey = Boolean(keyring?.passkeys?.length) && (await passkeysAvailable());

  return {
    gate: {
      hasKeyring: keyring !== undefined,
      canUsePasskey,
      autoPasskey: canUsePasskey && devicePasskey(user.uid) !== null,
      newDevice: keyring !== undefined && devicePasskey(user.uid) === null,
      askSavedDevice(onChange) {
        const request = doc(deviceArea);
        let stopped = false;
        let stopWatching: (() => void) | undefined;
        const withdraw = () => {
          stopped = true;
          stopWatching?.();
          void deleteDoc(request).catch(() => undefined);
        };
        const ask = async () => {
          const pair = await createDevicePair();
          await setDoc(request, {
            publicKey: pair.publicKey,
            device: deviceName(navigator.userAgent),
            at: serverTimestamp(),
          });
          if (stopped) {
            withdraw();
            return;
          }
          onChange({ status: 'waiting', code: await safetyCode(user.uid, pair.publicKey) });
          stopWatching = onSnapshot(
            request,
            (snapshot) => {
              const answer = snapshot.data() as StoredDeviceRequest | undefined;
              if (answer?.status === 'denied') {
                onChange({ status: 'denied' });
                withdraw();
              }
              if (answer?.status !== 'approved' || !answer.locked) return;
              void openForDevice(answer.locked, pair.privateKey, user.uid)
                .then(async (pkcs8) => {
                  const stored = await readKeyring();
                  if (!stored) throw new Error('Your key could not be found.');
                  onChange({ status: 'approved', access: await enterWith(pkcs8, stored) });
                })
                .catch(() => onChange({ status: 'denied' }))
                .finally(withdraw);
            },
            () => undefined,
          );
        };
        // The passphrase still works if this can't be sent.
        void ask().catch(() => undefined);
        return withdraw;
      },
      async unlockWithPasskey() {
        // Fetched again, as this screen may have been open a while, but while Face ID is asked.
        const keys = reads?.onDevice && readsKeys ? readsKeys : readKeys();
        keys.catch(() => undefined);
        const stored = await (reads?.onDevice ? reads.keyring : readKeyring());
        if (!stored || !stored.passkeys?.length) throw new Error('Your key could not be found.');
        const { entry, pkcs8 } = await unlockWithSavedPasskey(stored);
        devicePasskey(user.uid, entry.id);
        return enterWith(pkcs8, stored, keys);
      },
      async create(passphrase) {
        const created = await createKeyring(passphrase);
        const keyring = { ...created.keyring, agreedToPrivacy: PRIVACY_VERSION };
        await setDoc(keyringDoc, keyring);
        return {
          recoveryCode: created.recoveryCode,
          passkeyAvailable: await passkeysAvailable(),
          enablePasskey: () => addPasskey(keyring, created.pkcs8),
          enter: async () => enterWith(created.pkcs8, (await readKeyring()) ?? keyring),
        };
      },
      async unlock(passphrase) {
        // Asked for while the passphrase is worked through, which takes a second or so.
        const keys = readKeys();
        keys.catch(() => undefined);
        const stored = await readKeyring();
        if (!stored) throw new Error('Your key could not be found.');
        let pkcs8: Uint8Array;
        try {
          pkcs8 = await unlockWithPassphrase(stored, passphrase);
        } catch {
          throw new Error('That passphrase is not correct.');
        }
        return enterWith(pkcs8, stored, keys);
      },
      async recover(code, passphrase) {
        const stored = await readKeyring();
        if (!stored) throw new Error('Your key could not be found.');
        let pkcs8: Uint8Array;
        try {
          pkcs8 = await unlockWithRecoveryCode(stored, code);
        } catch {
          throw new Error('That recovery code is not correct.');
        }
        const updated = await withNewPassphrase(stored, pkcs8, passphrase);
        await setDoc(keyringDoc, updated);
        return enterWith(pkcs8, updated);
      },
      async startOver() {
        if (owner) {
          await deleteHousehold(db, householdId);
        } else {
          await deleteDoc(memberDoc(user.uid));
          await deleteDoc(requestDoc(user.uid));
        }
        await deleteKeyring(db, user.uid);
      },
    },
  };
}
