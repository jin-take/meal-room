import { getApp, getApps, initializeApp } from 'firebase/app';
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut as firebaseSignOut, type User } from 'firebase/auth';

const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
const apiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
const appId = import.meta.env.VITE_FIREBASE_APP_ID?.trim();
const authDomain = import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || (projectId ? `${projectId}.firebaseapp.com` : '');

const firebaseApp = projectId && apiKey && appId
  ? (getApps().length ? getApp() : initializeApp({
      apiKey,
      appId,
      authDomain,
      projectId,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim(),
    }))
  : null;

const auth = firebaseApp ? getAuth(firebaseApp) : null;
export const isFirebaseConfigured = Boolean(auth);

export function observeAuth(callback: (user: User | null) => void) {
  return auth ? onAuthStateChanged(auth, callback) : () => undefined;
}

export function currentFirebaseUser() {
  return auth?.currentUser ?? null;
}

export async function firebaseIdToken() {
  const user = currentFirebaseUser();
  if (!user) throw new Error('Googleでログインしてください。');
  return user.getIdToken();
}

export async function signInWithGoogle() {
  if (!auth) throw new Error('FirebaseのWeb設定がありません。環境設定を確認してください。');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  await signInWithPopup(auth, provider);
}

export async function signOutFromFirebase() {
  if (auth) await firebaseSignOut(auth);
}
