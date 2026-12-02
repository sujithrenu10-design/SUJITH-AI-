import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase with auto-provisioned applet config
const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Configure Google Auth Provider with account selection prompt
const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/userinfo.email');
provider.addScope('https://www.googleapis.com/auth/userinfo.profile');
// Force the authentic Google "Choose an account" picker screen
provider.setCustomParameters({
  prompt: 'select_account',
});

let cachedAccessToken: string | null = null;

export async function loginWithGoogle(): Promise<{
  user: { id: string; email: string; name: string; photoURL?: string | null };
  accessToken: string;
}> {
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || '';
    cachedAccessToken = accessToken;

    const email = result.user.email || '';
    const name = result.user.displayName || (email ? email.split('@')[0] : 'Google User');
    const id = result.user.uid;
    const photoURL = result.user.photoURL;

    return {
      user: { id, email, name, photoURL },
      accessToken,
    };
  } catch (error: unknown) {
    console.error('Google Sign-In Error:', error);
    throw error;
  }
}

export async function logoutGoogle(): Promise<void> {
  try {
    await signOut(auth);
    cachedAccessToken = null;
  } catch (err) {
    console.error('Logout error:', err);
  }
}

export function subscribeToAuth(callback: (user: FirebaseUser | null) => void) {
  return onAuthStateChanged(auth, callback);
}

export function getCachedAccessToken(): string | null {
  return cachedAccessToken;
}
