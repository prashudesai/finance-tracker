const DEVICE_DATABASE = 'finance-vault';

const DEVICE_STORE = 'keys';

const passkeyFlag = (uid: string) => `finance-vault-passkey:${uid}`;

/**
 * The passkey this device uses. A device with one keeps no key, so each visit needs Face ID or
 * a fingerprint. Pass an id to set it, or null to clear it.
 */
export function devicePasskey(uid: string, value?: string | null) {
  try {
    if (value) localStorage.setItem(passkeyFlag(uid), value);
    if (value === null) localStorage.removeItem(passkeyFlag(uid));
    return localStorage.getItem(passkeyFlag(uid));
  } catch {
    return null;
  }
}

function openDeviceStore() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DEVICE_DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(DEVICE_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Device storage failed.'));
  });
}

async function deviceStore<Value>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<Value>,
) {
  const database = await openDeviceStore();
  try {
    return await new Promise<Value>((resolve, reject) => {
      const request = run(database.transaction(DEVICE_STORE, mode).objectStore(DEVICE_STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Device storage failed.'));
    });
  } finally {
    database.close();
  }
}

/** Device memory is a convenience. Without it, the passphrase is asked for each visit. */
export async function rememberOnDevice(uid: string, key: CryptoKey) {
  try {
    await deviceStore<IDBValidKey>('readwrite', (store) => store.put(key, uid));
  } catch {
    // The passphrase still works next time.
  }
}

export async function recallFromDevice(uid: string) {
  try {
    return (
      (await deviceStore<CryptoKey | undefined>('readonly', (store) => store.get(uid))) ?? null
    );
  } catch {
    return null;
  }
}

export async function forgetOnDevice(uid: string) {
  devicePasskey(uid, null);
  try {
    await deviceStore<undefined>('readwrite', (store) => store.delete(uid));
  } catch {
    // Nothing was kept here.
  }
}
