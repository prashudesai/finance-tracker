import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  browserPopupRedirectResolver,
  GoogleAuthProvider,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';

/**
 * Signing in, on its own: the sign-in screen needs this and not the database, which is a much
 * larger download. Everything that reads or writes records is in `firebase.ts`.
 */

// Firebase web configuration identifies the project; it is not a secret.
export const app = initializeApp({
  apiKey: 'AIzaSyAecTwMoXpLt53cgbOQcdUA4-dtQiRF2iQ',
  authDomain: 'finance-trackerp.firebaseapp.com',
  projectId: 'finance-trackerp',
  appId: '1:223707453815:web:2d35079b430a7ee15ae972',
});

export const auth = initializeAuth(app, {
  persistence: browserLocalPersistence,
  popupRedirectResolver: browserPopupRedirectResolver,
});

export const watchUser = (onChange: (user: User | null) => void) =>
  onAuthStateChanged(auth, onChange);

export const signIn = () => signInWithPopup(auth, new GoogleAuthProvider());
