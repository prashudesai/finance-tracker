import type { User } from 'firebase/auth';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { plainError } from './data/errors';
import type { TrackerRepository } from './data/repository';
import { rememberMembership } from './data/membershipMemory';
import type { VaultAccess, VaultGate, VaultMembership, VaultReads } from './data/vaultTypes';
import { SignIn } from './features/auth/SignIn';
import release from './release.json';
import { installErrorReporting } from './ui/errorSink';
import { localDate } from './ui/format';
import { LoadingScreen } from './ui/Skeleton';
import type { Account, FeedbackKind, Shell as ShellPage } from './Shell';

// Shown to few visits, so each loads when it's needed and stays out of the first download.
const FeaturesPage = lazy(() =>
  import('./features/about/FeaturesPage').then(({ FeaturesPage: Page }) => ({ default: Page })),
);
const PrivacyPage = lazy(() =>
  import('./features/privacy/PrivacyPage').then(({ PrivacyPage: Page }) => ({ default: Page })),
);
const VaultScreen = lazy(() =>
  import('./features/vault/VaultScreen').then(({ VaultScreen: Page }) => ({ default: Page })),
);
const WaitingForApproval = lazy(() =>
  import('./features/vault/VaultScreen').then(({ WaitingForApproval: Page }) => ({
    default: Page,
  })),
);

/** The signed-in app and the database: both large, and neither needed to sign in. */
const loadShell = () => import('./Shell');
const loadDatabase = () => import('./data/firebase');

async function loadTracker() {
  try {
    const [firebase, { Shell }] = await Promise.all([loadDatabase(), loadShell()]);
    return { firebase, Shell };
  } catch {
    throw new Error('Your tracker could not be downloaded. Check your connection and try again.');
  }
}

/** Firebase keeps the signed-in person here, and takes a moment to say who it is. */
function signedInBefore() {
  try {
    return Object.keys(localStorage).some((key) => key.startsWith('firebase:authUser:'));
  } catch {
    return false;
  }
}

/** Fetches them while someone reads the sign-in screen, so signing in doesn't wait on them. */
function loadAhead() {
  const load = () => void loadTracker().catch(() => undefined);
  if ('requestIdleCallback' in window) window.requestIdleCallback(load);
  else setTimeout(load, 500);
}

type Session =
  | { status: 'loading' }
  | { status: 'signed-out'; signIn: () => void; error?: string }
  | {
      status: 'locked';
      gate: VaultGate;
      onAccess: (access: VaultAccess) => void;
      onSignOut: () => void;
      onStartOver: () => void;
    }
  | {
      status: 'waiting';
      access: Extract<VaultAccess, { status: 'waiting' }>;
      onAccess: (access: VaultAccess) => void;
      onSignOut: () => void;
    }
  | {
      status: 'ready';
      // Passed along already loaded: a lazy one would show the loading screen a second time.
      Shell: typeof ShellPage;
      repository: TrackerRepository;
      account: Account;
    };

const REMOVED_MESSAGE =
  'Your access to this family tracker was removed. Sign in again to start your own tracker.';

type Database = Awaited<ReturnType<typeof loadDatabase>>;

function accountFor(
  firebase: Database,
  user: User,
  membership: VaultMembership,
  access: Extract<VaultAccess, { status: 'open' }>,
  signOut: () => void,
): Account {
  return {
    name: user.displayName ?? user.email ?? 'You',
    email: user.email ?? '',
    role: membership.role,
    ...(user.photoURL ? { photo: user.photoURL } : {}),
    signOut,
    deleteAccount: (clearMemberData: () => Promise<void>) =>
      firebase.deleteAccount(user, membership, clearMemberData),
    sendFeedback: (kind: FeedbackKind, text: string) =>
      firebase.sendFeedback({ kind, text, version: release.version, day: localDate() }),
    security: access.tools,
    ...(access.owner ? { family: firebase.familyAccess(user.uid, access.owner) } : {}),
  };
}

/** Firebase loads on demand, so the preview and tests never touch it. */
function useFirebaseSession(): Session {
  const [session, setSession] = useState<Session>({ status: 'loading' });

  useEffect(() => {
    let stop: (() => void) | undefined;
    let stopReports: (() => void) | undefined;
    let stopMembership: (() => void) | undefined;
    let farewell = '';
    let active = true;
    let visit = 0;
    // Opening the tracker needs them, so they download while Firebase finds who is signed in.
    if (signedInBefore()) void loadTracker().catch(() => undefined);
    void import('./data/firebaseAuth').then((auth) => {
      if (!active) return;
      const signIn = () => {
        auth.signIn().catch((error: unknown) => {
          const message = plainError(error, 'Sign-in did not finish. Please try again.');
          setSession({ status: 'signed-out', signIn, error: message });
        });
      };
      stopReports = installErrorReporting(async (report) =>
        (await loadDatabase()).sendErrorReport(report),
      );
      stop = auth.watchUser((user) => {
        visit += 1;
        const thisVisit = visit;
        // Signing out, or as someone else, while the tracker is still opening leaves it behind.
        const current = () => active && thisVisit === visit;
        if (!user) {
          stopMembership?.();
          stopMembership = undefined;
          setSession({
            status: 'signed-out',
            signIn,
            ...(farewell ? { error: farewell } : {}),
          });
          farewell = '';
          loadAhead();
          return;
        }
        let tries = 0;
        const open = async (fromDevice: boolean) => {
          tries += 1;
          const thisTry = tries;
          // Opening again, such as when the keys changed elsewhere, leaves the first one behind.
          const latest = () => current() && thisTry === tries;
          setSession({ status: 'loading' });
          try {
            await start(latest, fromDevice);
          } catch (error) {
            if (!latest()) return;
            const message = plainError(
              error,
              'Your tracker could not be opened. Please try again.',
            );
            setSession({ status: 'signed-out', signIn, error: message });
          }
        };
        const start = async (latest: () => boolean, fromDevice: boolean) => {
          const { firebase, Shell } = await loadTracker();
          if (!latest()) return;
          const onSignOut = () => void firebase.signOutUser();
          const removed = () => {
            farewell = REMOVED_MESSAGE;
            onSignOut();
          };
          const unlock = async (
            membership: VaultMembership,
            reads: VaultReads,
            confirmed?: Promise<void>,
          ) => {
            const onAccess = (access: VaultAccess) => {
              if (!latest()) return;
              if (access.status === 'waiting') {
                setSession({ status: 'waiting', access, onAccess, onSignOut });
                return;
              }
              setSession({
                status: 'ready',
                Shell,
                repository: firebase.createFirestoreRepository(
                  membership.householdId,
                  access.codec,
                  confirmed,
                ),
                account: accountFor(firebase, user, membership, access, onSignOut),
              });
            };
            const opened = await firebase.openVault(user, membership, reads);
            if (!latest()) return;
            if ('access' in opened) onAccess(opened.access);
            else {
              const onStartOver = () => void open(false);
              setSession({ status: 'locked', gate: opened.gate, onAccess, onSignOut, onStartOver });
            }
          };

          const answers = firebase.askForKeys(user);
          const belongs = firebase.resolveMembership(user, answers);
          // Waited for below, by which time it may already have failed.
          belongs.catch(() => undefined);
          const copy = fromDevice ? await firebase.keysOnDevice(user) : null;
          if (!latest()) return;
          if (copy) {
            // An owner's tracker opens with the keys kept here, while the server checks they're
            // still right. If not, or they've joined someone else's tracker, it opens again.
            const confirmed = belongs
              .then(
                async ({ householdId }) =>
                  householdId === user.uid && (await firebase.copyIsCurrent(copy, answers)),
              )
              .catch(() => false)
              .then((unchanged) => {
                if (unchanged) return;
                if (latest()) void open(false);
                throw new Error('Your tracker changed on another device. Please try again.');
              });
            // Only a save waits for this, and there may not be one.
            confirmed.catch(() => undefined);
            const own = { householdId: user.uid, role: 'owner' as const };
            const opened = await unlock(own, firebase.readsFromDevice(user, copy), confirmed).then(
              () => true,
              () => false,
            );
            if (opened || !latest()) return;
          }
          const membership = await belongs;
          if (!latest()) return;
          const { householdId, role } = membership;
          const wasMember = rememberMembership(user.uid, role === 'owner' ? null : householdId);
          // Removed while the app was closed. Signing in again starts their own tracker.
          if (wasMember && role === 'owner') {
            removed();
            return;
          }
          stopMembership?.();
          stopMembership =
            role === 'owner' ? undefined : firebase.onMembershipRemoved(user, removed);
          await unlock(membership, answers);
        };
        void open(true);
      });
    });
    return () => {
      active = false;
      stop?.();
      stopReports?.();
      stopMembership?.();
    };
  }, []);

  return session;
}

const RELOCK_AFTER_MS = 5 * 60 * 1000;

/** With Face ID on, coming back after a break reloads, which asks again. */
function useRelockOnReturn(enabled: () => boolean) {
  useEffect(() => {
    let hiddenAt = 0;
    const update = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > RELOCK_AFTER_MS && enabled()) {
        window.location.reload();
      }
    };
    document.addEventListener('visibilitychange', update);
    return () => document.removeEventListener('visibilitychange', update);
  }, [enabled]);
}

function SignedInApp() {
  const session = useFirebaseSession();
  const passkey = session.status === 'ready' ? session.account.security?.passkey : undefined;
  useRelockOnReturn(useCallback(() => passkey?.enabled() ?? false, [passkey]));
  if (session.status === 'loading') return <LoadingScreen />;
  if (session.status === 'signed-out') {
    return <SignIn error={session.error} onSignIn={session.signIn} />;
  }
  if (session.status === 'locked') {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <VaultScreen
          gate={session.gate}
          onAccess={session.onAccess}
          onSignOut={session.onSignOut}
          onStartOver={session.onStartOver}
        />
      </Suspense>
    );
  }
  if (session.status === 'waiting') {
    return (
      <Suspense fallback={<LoadingScreen />}>
        <WaitingForApproval
          access={session.access}
          onAccess={session.onAccess}
          onSignOut={session.onSignOut}
        />
      </Suspense>
    );
  }
  return <session.Shell account={session.account} repository={session.repository} />;
}

// The sample-data app is left out of real builds entirely.
const PreviewApp =
  import.meta.env.VITE_DATA_SOURCE === 'memory'
    ? lazy(() => import('./PreviewApp').then(({ PreviewApp: Page }) => ({ default: Page })))
    : null;

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route
          element={
            <Suspense fallback={<LoadingScreen />}>
              <FeaturesPage />
            </Suspense>
          }
          path="/features"
        />
        <Route
          element={
            <Suspense fallback={<LoadingScreen />}>
              <PrivacyPage />
            </Suspense>
          }
          path="/privacy"
        />
        <Route
          element={
            PreviewApp ? (
              <Suspense fallback={<LoadingScreen />}>
                <PreviewApp />
              </Suspense>
            ) : (
              <SignedInApp />
            )
          }
          path="*"
        />
      </Routes>
    </BrowserRouter>
  );
}
