// Firebase is optional. Without the VITE_FIREBASE_* variables the app runs on this device only.
const env = import.meta.env || {};
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
};

// Accounts now live on this app's own server (api/cloud.js, a private Vercel Blob store), so
// Firebase is no longer used for sign-in or sync. Its helpers stay for the sync code's shape.
export const firebaseReady = false && Boolean(config.apiKey && config.authDomain && config.projectId && config.storageBucket && config.appId);

let loading;
/** Loads the SDK the first time it is needed. */
export function firebase() {
  if (!firebaseReady) return Promise.reject(new Error('Firebase is not set up. Add the VITE_FIREBASE_ values to .env.production.'));
  loading ||= (async () => {
    const [app, auth, fs, st] = await Promise.all([import('firebase/app'), import('firebase/auth'), import('firebase/firestore'), import('firebase/storage')]);
    const instance = app.initializeApp(config);
    const sdk = {
      auth, fs, st,
      authInstance: auth.getAuth(instance),
      store: fs.initializeFirestore(instance, { ignoreUndefinedProperties: true }),
      bucket: st.getStorage(instance),
    };
    if (env.VITE_FIREBASE_EMULATORS === 'true') {
      auth.connectAuthEmulator(sdk.authInstance, 'http://127.0.0.1:9099', { disableWarnings: true });
      fs.connectFirestoreEmulator(sdk.store, '127.0.0.1', 8080);
      st.connectStorageEmulator(sdk.bucket, '127.0.0.1', 9199);
    }
    return sdk;
  })();
  return loading;
}

export async function watchUser(fn) {
  const { auth, authInstance } = await firebase();
  return auth.onAuthStateChanged(authInstance, fn);
}

export async function signIn(email, password) {
  const { auth, authInstance } = await firebase();
  return auth.signInWithEmailAndPassword(authInstance, email, password);
}
export async function signUp(email, password) {
  const { auth, authInstance } = await firebase();
  return auth.createUserWithEmailAndPassword(authInstance, email, password);
}
export async function signInGoogle() {
  const { auth, authInstance } = await firebase();
  return popupOrRedirect(auth, authInstance, new auth.GoogleAuthProvider());
}
/** Sign in with Apple (turn on the Apple provider in Firebase Authentication first). */
export async function signInApple() {
  const { auth, authInstance } = await firebase();
  const provider = new auth.OAuthProvider('apple.com');
  provider.addScope('email');
  provider.addScope('name');
  return popupOrRedirect(auth, authInstance, provider);
}
// A pop-up keeps the page as it is; when a phone blocks it, the whole page goes to the provider
// and comes back signed in (watchUser picks that up).
async function popupOrRedirect(auth, authInstance, provider) {
  try {
    return await auth.signInWithPopup(authInstance, provider);
  } catch (e) {
    if (e?.code === 'auth/popup-blocked' || e?.code === 'auth/operation-not-supported-in-this-environment') {
      return auth.signInWithRedirect(authInstance, provider);
    }
    throw e;
  }
}
/**
 * Creates an account with a user name and phone number. The phone number is kept on the server,
 * where "Forgot password" checks it. If it cannot be saved, the new account is removed again,
 * so nobody is left with an account they could never reset.
 */
export async function createAccount(username, email, password, phone) {
  const { auth, authInstance } = await firebase();
  const made = await auth.createUserWithEmailAndPassword(authInstance, email, password);
  try {
    await auth.updateProfile(made.user, { displayName: username }).catch(() => {});
    await accountCall({ action: 'details', username, phone }, await made.user.getIdToken());
  } catch (e) {
    await made.user.delete().catch(() => auth.signOut(authInstance));
    throw e;
  }
  return made;
}
/** "Forgot password", step 1: email and phone must belong to the same account. */
export const checkEmailAndPhone = (email, phone) => accountCall({ action: 'verify', email, phone });
/** Step 2: the new password, with the note step 1 returned. */
export const setNewPassword = (note, password) => accountCall({ action: 'reset', note, password });

async function accountCall(body, idToken) {
  let answer;
  try {
    answer = await fetch('/api/account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(idToken && { Authorization: `Bearer ${idToken}` }) },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('No internet connection.');
  }
  const out = await answer.json().catch(() => ({}));
  if (answer.status === 404) throw new Error('The account server is not running. On your computer use "vercel dev", or try it on your Vercel site.');
  if (!answer.ok) throw new Error(out.error || 'Something went wrong. Try again.');
  return out;
}
export async function resetPassword(email) {
  const { auth, authInstance } = await firebase();
  return auth.sendPasswordResetEmail(authInstance, email);
}
export async function signOut() {
  const { auth, authInstance } = await firebase();
  return auth.signOut(authInstance);
}

const MESSAGES = {
  'auth/invalid-credential': 'That email and password do not match. Check them, or reset the password.',
  'auth/user-not-found': 'That email and password do not match. Check them, or reset the password.',
  'auth/wrong-password': 'That email and password do not match. Check them, or reset the password.',
  'auth/invalid-email': 'Enter a full email address.',
  'auth/missing-password': 'Enter a password.',
  'auth/email-already-in-use': 'There is already an account for this email. Sign in instead.',
  'auth/weak-password': 'Use a password with at least 8 characters.',
  'auth/popup-blocked': 'The browser blocked the sign-in window. Allow pop-ups for this site.',
  'auth/popup-closed-by-user': 'The sign-in window closed before sign-in finished.',
  'auth/cancelled-popup-request': 'The sign-in window closed before sign-in finished.',
  'auth/account-exists-with-different-credential': 'This email already has an account with another sign-in method. Use that method.',
  'auth/unauthorized-domain': 'Add this web address under Authorized domains in Firebase Authentication.',
  'auth/operation-not-allowed': 'Turn on this sign-in method in the Firebase console.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
  'auth/network-request-failed': 'No internet connection.',
  'permission-denied': 'Firebase refused access. Deploy the security rules that came with the project.',
  'storage/unauthorized': 'Firebase refused the upload. Deploy storage.rules, or check the file is under the size limit.',
  'storage/quota-exceeded': 'Your Firebase storage is full. Delete cloud videos or upgrade the plan.',
  'storage/retry-limit-exceeded': 'The upload kept failing. Check your connection and try again.',
  'storage/canceled': 'Upload cancelled.',
  unavailable: 'Firebase cannot be reached. Changes stay on this device and sync later.',
};
export const cloudMessage = (e) => MESSAGES[e?.code] || e?.message || 'Something went wrong with Firebase.';
