const memberFlag = (uid: string) => `finance-family-member:${uid}`;

/**
 * Remembers whose household a family member belongs to, so a removal is noticed on their next
 * visit, and their keys can be asked for straight away. Null for someone with their own tracker.
 */
export function rememberMembership(uid: string, householdId: string | null) {
  try {
    const was = localStorage.getItem(memberFlag(uid)) !== null;
    if (householdId !== null) localStorage.setItem(memberFlag(uid), householdId);
    else localStorage.removeItem(memberFlag(uid));
    return was;
  } catch {
    return false;
  }
}

/** Whether someone was a family member on their last visit here. */
export function knownMember(uid: string) {
  try {
    return localStorage.getItem(memberFlag(uid)) !== null;
  } catch {
    // Can't tell, so don't assume the tracker is their own.
    return true;
  }
}

/** Versions before 1.64 noted only that someone was a member, as this. */
const HOUSEHOLD_UNKNOWN = '1';

export function memberHousehold(uid: string) {
  try {
    const noted = localStorage.getItem(memberFlag(uid));
    return noted === HOUSEHOLD_UNKNOWN ? null : noted;
  } catch {
    return null;
  }
}

/**
 * What `read` finds, or nothing when there's no connection and this person isn't a family member
 * here. Firestore can't say offline that a document doesn't exist, and an owner has no
 * invitation, so without this an owner couldn't open the app offline. A member still gets the
 * error: treating them as an owner would look like a removal and sign them out.
 */
export async function invitationOrOffline<Found>(
  uid: string,
  read: () => Promise<Found>,
): Promise<Found | undefined> {
  try {
    return await read();
  } catch (error) {
    const offline = error instanceof Error && 'code' in error && error.code === 'unavailable';
    if (offline && !knownMember(uid)) return undefined;
    throw error;
  }
}
