import {
  collection,
  deleteDoc,
  doc,
  type Firestore,
  getDocsFromServer,
  writeBatch,
} from 'firebase/firestore';
import { forgetOnDevice } from './deviceKey';
import { COLLECTION_NAMES } from './repository';

export const BATCH_SIZE = 400;

/**
 * Removes every stored document, asked of the server so nothing is missed. That includes
 * records this device hasn't loaded and any saved before encryption.
 */
export async function deleteHousehold(db: Firestore, householdId: string) {
  for (const name of [...COLLECTION_NAMES, 'requests', 'keys']) {
    const rows = await getDocsFromServer(collection(db, 'households', householdId, name));
    for (let start = 0; start < rows.docs.length; start += BATCH_SIZE) {
      const batch = writeBatch(db);
      for (const row of rows.docs.slice(start, start + BATCH_SIZE)) batch.delete(row.ref);
      await batch.commit();
    }
  }
}

/** Removes a person's own keys from a household they belong to. */
export async function deleteMemberKeys(db: Firestore, uid: string, householdId: string) {
  await deleteDoc(doc(db, 'households', householdId, 'keys', uid));
  await deleteDoc(doc(db, 'households', householdId, 'requests', uid));
}

export async function deleteKeyring(db: Firestore, uid: string) {
  const requests = await getDocsFromServer(collection(db, 'keyrings', uid, 'deviceRequests'));
  await Promise.all(requests.docs.map((row) => deleteDoc(row.ref)));
  await deleteDoc(doc(db, 'keyrings', uid));
  await forgetOnDevice(uid);
}
