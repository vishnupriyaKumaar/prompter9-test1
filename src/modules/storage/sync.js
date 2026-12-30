// Two-way sync of scripts, recording details and settings; the newest edit wins.
// Deletions leave a marker in Firestore so other devices remove the item too.
import { STORAGE_LIMIT, db, changed, onChange, kvGet, kvSet, settingsKey } from './db.js';
import { firebase } from './firebase.js';

let uid = null;
let timer;
let running = null;
let again = false;
let stopListening;
let report = () => {};
let storage = firebase; // where the account's data lives: this app's own cloud, or Firebase

export function startSync(userId, onStatus, using = firebase) {
  stopSync();
  uid = userId;
  report = onStatus;
  storage = using;
  const offChanges = onChange((what) => ['scripts', 'recordings', 'settings'].includes(what) && queue());
  // Picks up what the user did on their other phones and computers: when the app comes back
  // to the front, and every 45 seconds while it is open.
  const page = typeof document === 'undefined' ? null : document;
  const seen = () => !page || page.visibilityState === 'visible';
  const wake = () => seen() && queue(500);
  const tick = setInterval(() => seen() && syncNow().catch(() => {}), 45000);
  page?.addEventListener('visibilitychange', wake);
  globalThis.addEventListener?.('online', wake);
  stopListening = () => {
    offChanges();
    clearInterval(tick);
    page?.removeEventListener('visibilitychange', wake);
    globalThis.removeEventListener?.('online', wake);
  };
  return syncNow();
}

export function stopSync() {
  uid = null;
  backup?.cancel();
  clearTimeout(timer);
  stopListening?.();
}

const queue = (wait = 3000) => {
  clearTimeout(timer);
  timer = setTimeout(() => syncNow().catch(() => {}), wait);
};

export async function syncNow() {
  if (!uid) return;
  if (running) {
    again = true;
    return running;
  }
  report({ state: 'syncing' });
  const who = uid;
  running = run(who)
    .then(() => report({ state: 'synced', at: Date.now() }))
    .then(() => { backUpVideos(who).catch(() => {}); })
    .catch((error) => {
      report({ state: 'error', error });
      throw error;
    })
    .finally(() => {
      running = null;
      if (again) {
        again = false;
        queue();
      }
    });
  return running;
}

async function run(user) {
  const sdk = await storage();
  const d = await db();
  await pushDeletions(sdk, d, user);
  const a = await syncKind(sdk, d, user, 'scripts');
  const b = await syncKind(sdk, d, user, 'recordings');
  await uploadDocuments(sdk, d, user);
  await syncSettings(sdk, user);
  if (a || b) changed('synced');
}

async function pushDeletions({ fs, st, store, bucket }, d, user) {
  for (const t of await d.getAll('tombstones')) {
    if (t.owner && t.owner !== user) continue;
    await fs.setDoc(fs.doc(store, 'users', user, t.kind, t.id), { deleted: true, updatedAt: t.at });
    const path = t.kind === 'recordings' ? videoPath(user, t.id) : t.fileName && documentPath(user, t.id, t.fileName);
    if (path) await st.deleteObject(st.ref(bucket, path)).catch((e) => e.code !== 'storage/object-not-found' && Promise.reject(e));
    await d.delete('tombstones', t.id);
  }
}

// Documents and timelines nest arrays, which Firestore does not allow, so they travel as JSON.
// Firestore also caps a document at 1 MB; an oversized timeline stays on the device.
const JSON_FIELDS = ['doc', 'scriptDoc', 'timeline'];
function pack({ owner, ...item }) {
  const out = { ...item };
  for (const f of JSON_FIELDS) {
    if (!out[f]) continue;
    const json = JSON.stringify(out[f]);
    delete out[f];
    if (f !== 'timeline' || json.length < 600000) out[`${f}Json`] = json;
  }
  return out;
}
function unpack(data, owner) {
  const out = { ...data, owner };
  for (const f of JSON_FIELDS) {
    if (out[`${f}Json`]) out[f] = JSON.parse(out[`${f}Json`]);
    delete out[`${f}Json`];
  }
  return out;
}

async function syncKind({ fs, store }, d, user, kind) {
  const col = fs.collection(store, 'users', user, kind);
  const remote = new Map((await fs.getDocs(col)).docs.map((s) => [s.id, s.data()]));
  // Only this account's items: another person's work on the same device never reaches this account.
  const local = new Map((await d.getAll(kind)).filter((x) => x.owner === user && x.status !== 'recording').map((x) => [x.id, x]));
  let pulled = false;
  const writes = [];

  for (const [id, item] of local) {
    const r = remote.get(id);
    const stamp = item.updatedAt || item.createdAt;
    if (r?.deleted && r.updatedAt >= stamp) {
      await d.delete(kind, id);
      if (kind === 'recordings') await d.delete('videos', id);
      pulled = true;
    } else if (!r || r.deleted || r.updatedAt < stamp) {
      writes.push([id, pack({ ...item, updatedAt: stamp })]);
    } else if (r.updatedAt > stamp) {
      await d.put(kind, unpack({ ...r, id }, user));
      pulled = true;
    }
  }
  // Sent together where the storage allows it, one by one where it does not.
  if (fs.setMany) await fs.setMany(col, writes);
  else for (const [id, data] of writes) await fs.setDoc(fs.doc(col, id), data);

  for (const [id, r] of remote) {
    if (local.has(id) || r.deleted || (await d.get('tombstones', id))) continue;
    const there = await d.get(kind, id);
    if (there && there.owner !== user) continue; // the same id under another account: leave both alone
    await d.put(kind, unpack({ ...r, id }, user));
    pulled = true;
  }
  return pulled;
}

async function uploadDocuments({ st, bucket }, d, user) {
  for (const f of await d.getAll('files')) {
    if (f.uploaded === user) continue;
    const script = await d.get('scripts', f.scriptId);
    if (!script || script.owner !== user) continue;
    await st.uploadBytes(st.ref(bucket, documentPath(user, f.scriptId, f.name)), f.blob);
    await d.put('files', { ...f, uploaded: user });
  }
}

async function syncSettings({ fs, store }, user) {
  const ref = fs.doc(store, 'users', user, 'settings', 'app');
  const snap = await fs.getDoc(ref);
  const local = await kvGet(settingsKey(user), null);
  const remote = snap.exists() ? snap.data() : null;
  if (remote && (!local || remote.updatedAt > (local.updatedAt || 0))) {
    await kvSet(settingsKey(user), JSON.parse(remote.json));
    changed('settings-pulled');
  } else if (local && (!remote || (local.updatedAt || 0) > remote.updatedAt)) {
    await fs.setDoc(ref, { json: JSON.stringify(local), updatedAt: local.updatedAt || 0 });
  }
}

/*
 * Keeps every recording in the account. After each sync, videos that exist only on this device
 * are uploaded one at a time, so the user's other phones and computers can play and download them.
 * Interrupted uploads simply start again at the next sync.
 */
let backup = null;
async function backUpVideos(user) {
  if (backup || uid !== user) return;
  backup = { cancel() {} };
  try {
    await backUpEach(user);
  } finally {
    backup = null;
  }
}
async function backUpEach(user) {
  const settings = await kvGet(settingsKey(user), null);
  if (settings?.cloudBackup === false) return;
  const d = await db();
  const waiting = (await d.getAll('recordings')).filter((r) => r.owner === user && r.status === 'ready' && !r.cloudPath).sort((a, b) => a.createdAt - b.createdAt);
  for (const rec of waiting) {
    if (uid !== user) return;
    const blob = (await d.get('videos', rec.id))?.blob;
    if (!blob) continue;
    const task = uploadVideo(user, rec, blob, (p) => report({ state: 'uploading', progress: p, name: rec.name, left: waiting.length }));
    backup = task;
    try {
      const cloudPath = await task.promise;
      const now = await d.get('recordings', rec.id);
      if (now && now.owner === user) await d.put('recordings', { ...now, cloudPath, updatedAt: Date.now() });
      changed('recordings'); // sends the new details to the cloud at the next sync
    } catch (error) {
      if (uid === user && error?.code !== 'storage/canceled') report({ state: 'error', error });
      return;
    }
  }
  if (uid === user && waiting.length) report({ state: 'synced', at: Date.now() });
}
export const backingUp = () => Boolean(backup);

const videoPath = (user, id) => `users/${user}/videos/${id}`;
const documentPath = (user, id, name) => `users/${user}/documents/${id}/${name.replace(/[#[\]*?/\\]/g, '_')}`;

/** Uploads a recording. @returns {{promise: Promise<string>, cancel: () => void}} */
export function uploadVideo(user, rec, blob, onProgress) {
  let task;
  let cancelled = false;
  const promise = (async () => {
    const stored = (await (await db()).getAll('recordings')).filter((r) => r.cloudPath && r.owner === user && r.id !== rec.id);
    if (stored.reduce((sum, r) => sum + r.size, blob.size) > STORAGE_LIMIT) throw new Error('This upload would go over your 50 GB of cloud storage. Delete some cloud videos first.');
    const { st, bucket } = await storage();
    if (cancelled) throw Object.assign(new Error('Upload cancelled.'), { code: 'storage/canceled' });
    const ref = st.ref(bucket, videoPath(user, rec.id));
    task = st.uploadBytesResumable(ref, blob, { contentType: blob.type, customMetadata: { name: rec.name } });
    await new Promise((ok, no) => task.on('state_changed', (s) => onProgress(s.bytesTransferred / s.totalBytes), no, ok));
    return videoPath(user, rec.id);
  })();
  return { promise, cancel: () => { cancelled = true; task?.cancel(); } };
}

export async function cloudVideoUrl(path) {
  const { st, bucket } = await storage();
  return st.getDownloadURL(st.ref(bucket, path));
}

/** Copies a cloud video onto this device. Needs the bucket's CORS rule; see the README. */
export async function downloadVideo(rec) {
  const { st, bucket } = await storage();
  const blob = await st.getBlob(st.ref(bucket, rec.cloudPath));
  await (await db()).put('videos', { id: rec.id, blob });
  changed('recordings');
  return blob;
}
