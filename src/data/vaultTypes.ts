import type { Keyring, LockedHouseholdSecret, RecordCodec } from './crypto';

export interface VaultUser {
  uid: string;
  email: string;
}

export interface VaultMembership {
  householdId: string;
  role: 'owner' | 'editor' | 'viewer';
}

/** The household's keys, locked to one member. */
export interface MemberKey {
  email: string;
  publicKey: JsonWebKey;
  locked: LockedHouseholdSecret;
}

/** Keys read before unlocking starts, so it doesn't wait for one before asking for the next. */
export interface VaultReads {
  /** Whose keys were read, or null when that wasn't known yet. */
  householdId: string | null;
  keyring: Promise<Keyring | undefined>;
  keys: Promise<MemberKey | undefined> | null;
  /** This device's own copy, so Face ID can unlock with it rather than ask the server. */
  onDevice: boolean;
}

/** Someone waiting for the owner to share the household's keys. */
export interface AccessRequest {
  uid: string;
  email: string;
  code: string;
}

/** A new device asking one of this person's saved devices for their key. */
export interface DeviceRequest {
  id: string;
  device: string;
  code: string;
}

/** Where a new device's request has got to. */
export type DeviceAsk =
  | { status: 'waiting'; code: string }
  | { status: 'denied' }
  | { status: 'approved'; access: VaultAccess };

export interface VaultTools {
  changePassphrase(current: string, next: string): Promise<void>;
  newRecoveryCode(passphrase: string): Promise<string>;
  /** Forgets this device's key, so the next visit asks for the passphrase. */
  forgetDevice(): Promise<void>;
  /** Calls `onChange` now and whenever a new device asks. Returns how to stop. */
  watchDevices(onChange: (requests: DeviceRequest[]) => void): () => void;
  /** Without a passphrase, this uses Face ID or a fingerprint. */
  approveDevice(request: DeviceRequest, passphrase?: string): Promise<void>;
  denyDevice(request: DeviceRequest): Promise<void>;
  passkey: {
    available(): Promise<boolean>;
    /** True when opening the app on this device needs Face ID or a fingerprint. */
    enabled(): boolean;
    enable(passphrase: string): Promise<void>;
    disable(): Promise<void>;
  };
}

export interface OwnerTools {
  requests(): Promise<AccessRequest[]>;
  /** Calls `onChange` now and whenever someone asks for access. Returns how to stop. */
  watchRequests(onChange: (requests: AccessRequest[]) => void): () => void;
  approve(request: AccessRequest): Promise<void>;
  deny(request: AccessRequest): Promise<void>;
  /** Drops a member from the keys, then locks every record with a new key. */
  removeMember(email: string): Promise<void>;
}

export type VaultAccess =
  | { status: 'open'; codec: RecordCodec; tools: VaultTools; owner?: OwnerTools }
  | {
      status: 'waiting';
      code: string;
      retry(): Promise<VaultAccess>;
      /** Calls `onOpen` once the owner approves. Returns how to stop. */
      watch(onOpen: (access: VaultAccess) => void): () => void;
    };

/** What the unlock screen can do. */
export interface VaultGate {
  hasKeyring: boolean;
  canUsePasskey: boolean;
  /** This device has Face ID on, so the check starts without a tap where browsers allow it. */
  autoPasskey: boolean;
  /** This device has never unlocked, so a saved device can approve it. */
  newDevice: boolean;
  /** Asks saved devices for approval. Returns how to stop and withdraw the request. */
  askSavedDevice(onChange: (ask: DeviceAsk) => void): () => void;
  unlockWithPasskey(): Promise<VaultAccess>;
  create(passphrase: string): Promise<{
    recoveryCode: string;
    /** Whether setup can offer Face ID or a fingerprint on this device. */
    passkeyAvailable: boolean;
    enablePasskey(): Promise<void>;
    enter(): Promise<VaultAccess>;
  }>;
  unlock(passphrase: string): Promise<VaultAccess>;
  recover(code: string, passphrase: string): Promise<VaultAccess>;
  /** For someone who lost both. Deletes what can no longer be read. */
  startOver(): Promise<void>;
}
