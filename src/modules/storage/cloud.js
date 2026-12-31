// Accounts that work on every phone and computer, kept by this app's own server (api/cloud.js).
// The user only types an email, password and phone number; the same email and password then
// open the same account anywhere. Each account's data is reached only with its own session.
import { useSyncExternalStore } from 'react';
import { endTour, startTour } from './tour.js';

const KEY = 'prompter9-cloud-session';
const API = '/api/cloud';
const listeners = new Set();

function load() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
}
let snapshot = load();
function remember(next) {
  snapshot = next;
  if (!next) endTour(); // logged out: the new-account tips are over
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next));
    else localStorage.removeItem(KEY);
  } catch {
    /* private browsing: the session lasts until the tab closes */
  }
  listeners.forEach((f) => f());
}

/** The signed-in account ({ uid, email, name }), or null. Re-renders when it changes. */
export function useCloudAccount() {
  return useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), () => snapshot);
}
export const cloudAccount = () => snapshot;
export const signOutCloud = () => remember(null);

/* Whether this site's server has its accounts store connected. Asked once per visit. */
let status;
/** { on, google }: whether accounts are connected, and whether Continue with Google is set up. */
export function cloudInfo() {
  status ||= fetch(API, { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : { on: false }))
    .then((r) => ({ on: Boolean(r.on), google: Boolean(r.on && r.google) }), () => ({ on: false, google: false }));
  return status;
}
export const cloudOn = () => cloudInfo().then((i) => i.on);

async function call(body, { auth = true } = {}) {
  let res;
  try {
    res = await fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(auth && snapshot ? { Authorization: `Bearer ${snapshot.token}` } : {}) },
      body: JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error('No internet connection. Check it and try again.'), { offline: true });
  }
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && auth && snapshot) remember(null); // signed out elsewhere, or the password changed
  if (!res.ok) throw Object.assign(new Error(out.error || 'Something went wrong. Try again.'), { status: res.status });
  return out;
}

const keep = (r, isNew = false) => {
  if (isNew) startTour(r.uid); // only a brand-new account gets the first-time tips
  remember({ token: r.token, uid: r.uid, email: r.email, name: r.name });
  return snapshot;
};
export const createCloud = async (username, email, password, phone) => keep(await call({ action: 'create', username, email, password, phone }, { auth: false }), true);
export const signInCloud = async (email, password) => keep(await call({ action: 'signin', email, password }, { auth: false }));
/** Starts "Continue with Google": the page goes to Google and comes back signed in (api/google.js). */
export const continueWithGoogle = () => location.assign('/api/google');
/** The note Google's return brings becomes this device's session. */
export const googleHandoff = async (note) => {
  const r = await call({ action: 'handoff', note }, { auth: false });
  return keep(r, r.isNew === true);
};
export const checkCloud = (email, phone) => call({ action: 'verify', email, phone }, { auth: false });
export const resetCloud = (note, password) => call({ action: 'reset', note, password }, { auth: false });

/* ---------------------------------------------------------------------------------------------
 * The storage the sync code talks to. It has the same shape as the parts of Firebase that
 * sync.js uses, so the sync logic (newest edit wins, deletions follow) is shared.
 * Data paths look like users/{uid}/{kind}/{id}; file paths like users/{uid}/videos/{id}.
 * ------------------------------------------------------------------------------------------- */
const MAX_BATCH = 1.5 * 1024 * 1024; // keeps each request well under the server's limit

const listOf = async (kind) => (await call({ action: 'list', kind })).items || {};
const kindOf = (path) => path.split('/')[2];
const idOf = (path) => path.split('/')[3];

async function setMany(kind, entries) {
  let batch = {};
  let size = 0;
  for (const [id, data] of entries) {
    const n = JSON.stringify(data).length;
    if (size + n > MAX_BATCH && size) {
      await call({ action: 'set', kind, items: batch });
      batch = {};
      size = 0;
    }
    batch[id] = data;
    size += n;
  }
  if (size) await call({ action: 'set', kind, items: batch });
}

let uploader;
const blobClient = () => (uploader ||= import('@vercel/blob/client'));

/** Sends a file straight to the account's cloud storage, in parts when it is large. */
async function sendFile(path, blob, onProgress, signal) {
  const { uploadPresigned } = await blobClient();
  await uploadPresigned(path, blob, {
    access: 'private',
    handleUploadUrl: API,
    headers: { Authorization: `Bearer ${snapshot?.token}` },
    contentType: blob.type || 'application/octet-stream',
    multipart: blob.size > 32 * 1024 * 1024,
    abortSignal: signal,
    onUploadProgress: (e) => onProgress?.(e.total ? e.loaded / e.total : e.percentage / 100),
  });
}

const sdk = {
  store: {},
  bucket: {},
  fs: {
    collection: (_, ...parts) => ({ path: parts.join('/') }),
    doc: (base, ...parts) => [base?.path, ...parts].filter(Boolean).join('/'),
    async getDocs(col) {
      const items = await listOf(kindOf(col.path));
      return { docs: Object.entries(items).map(([id, data]) => ({ id, data: () => data })) };
    },
    async getDoc(path) {
      const item = (await listOf(kindOf(path)))[idOf(path)];
      return { exists: () => Boolean(item), data: () => item };
    },
    setDoc: (path, data) => setMany(kindOf(path), [[idOf(path), data]]),
    setMany: (col, entries) => setMany(kindOf(col.path), entries),
  },
  st: {
    ref: (_, path) => path,
    uploadBytes: (path, blob) => sendFile(path, blob),
    uploadBytesResumable(path, blob) {
      const abort = new AbortController();
      let started;
      return {
        cancel: () => abort.abort(),
        on(_event, progress, failed, done) {
          started ||= sendFile(path, blob, (p) => progress({ bytesTransferred: p * blob.size, totalBytes: blob.size }), abort.signal).then(done, (e) =>
            failed(abort.signal.aborted ? Object.assign(new Error('Upload cancelled.'), { code: 'storage/canceled' }) : e),
          );
        },
      };
    },
    deleteObject: (path) => call({ action: 'delfile', path }),
    getDownloadURL: async (path) => (await call({ action: 'fileurl', path })).url,
    async getBlob(path) {
      const { url } = await call({ action: 'fileurl', path });
      const res = await fetch(url);
      if (!res.ok) throw new Error('The video could not be fetched from your account. Try again.');
      return res.blob();
    },
  },
};
export const cloudSdk = async () => sdk;