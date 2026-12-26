const memberFlag = (uid: string) => `finance-family-member:${uid}`;

/** Remembers someone is a family member, so a removal is noticed on their next visit. */
export function rememberMembership(uid: string, member: boolean) {
  try {
    const was = localStorage.getItem(memberFlag(uid)) !== null;
    if (member) localStorage.setItem(memberFlag(uid), '1');
    else localStorage.removeItem(memberFlag(uid));
    return was;
  } catch {
    return false;
  }
}

function knownMember(uid: string) {
  try {
    return localStorage.getItem(memberFlag(uid)) !== null;
  } catch {
    // Can't tell, so don't assume the tracker is their own.
    return true;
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
