// Scripts and recordings. Each belongs to the account that was signed in when it was made,
// and only that account sees it, on this device and (with cloud sync) on every other.
import { db, newId, changed, kvGet, kvSet, currentOwner, setOwner as setOwnerId } from './db.js';
import { emptyDoc, tokenize } from '../scripts/text.js';

let owner = null;
export function setOwner(uid) {
  owner = uid || null;
  setOwnerId(owner);
}
// Signed in: only that account's things. Signed out: nothing at all.
const mine = (x) => Boolean(owner) && x.owner === owner;

/**
 * Work made on this device before accounts existed has no owner. The first account to sign in
 * here takes it over, once, so nothing is lost and nobody else ever sees it.
 */
export async function claimOldWork(uid) {
  const d = await db();
  if (!uid || (await d.get('kv', 'claimed-by'))) return;
  for (const kind of ['scripts', 'recordings']) {
    for (const item of await d.getAll(kind)) if (!item.owner) await d.put(kind, { ...item, owner: uid });
  }
  for (const kind of ['scripts', 'recordings']) {
    const old = await d.get('kv', `folders:${kind}`);
    if (old && !(await d.get('kv', `folders:${uid}:${kind}`))) await d.put('kv', old, `folders:${uid}:${kind}`);
  }
  const oldSettings = await d.get('kv', 'settings');
  if (oldSettings && !(await d.get('kv', `settings:${uid}`))) await d.put('kv', oldSettings, `settings:${uid}`);
  await d.put('kv', uid, 'claimed-by');
  changed('scripts');
  changed('recordings');
}
/**
 * Someone who used a device-only account before the site's cloud was connected, and then makes
 * a cloud account with the same email, gets that work moved into the cloud account.
 */
export async function adoptDeviceAccount(email, uid) {
  const from = `local:${String(email || '').trim().toLowerCase()}`;
  const d = await db();
  let moved = 0;
  for (const kind of ['scripts', 'recordings']) {
    for (const item of await d.getAll(kind)) {
      if (item.owner === from) {
        await d.put(kind, { ...item, owner: uid, updatedAt: Date.now() });
        moved += 1;
      }
    }
    const folders = await d.get('kv', `folders:${from}:${kind}`);
    if (folders) {
      const mine = new Set([...(await d.get('kv', `folders:${uid}:${kind}`)) || [], ...folders]);
      await d.put('kv', [...mine], `folders:${uid}:${kind}`);
      await d.delete('kv', `folders:${from}:${kind}`);
    }
  }
  const settings = await d.get('kv', `settings:${from}`);
  if (settings && !(await d.get('kv', `settings:${uid}`))) await d.put('kv', settings, `settings:${uid}`);
  if (moved) {
    changed('scripts');
    changed('recordings');
  }
}

const foldersKey = (kind) => `folders:${currentOwner() || 'guest'}:${kind}`;
const byRecent = (a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt);

/* Scripts */
export const listScripts = async () => (await (await db()).getAll('scripts')).filter(mine).sort(byRecent);
const ifMine = (x) => (x && mine(x) ? x : undefined);
export const getScript = async (id) => ifMine(await (await db()).get('scripts', id));

export async function saveScript(input) {
  const d = await db();
  const before = input.id ? await d.get('scripts', input.id) : null;
  if (before && !mine(before)) throw new Error('This script belongs to another account.');
  const doc = input.doc || before?.doc || emptyDoc();
  const script = {
    folder: '',
    look: {},
    createdAt: Date.now(),
    ...before,
    ...input,
    id: input.id || newId(),
    title: (input.title ?? before?.title ?? '').trim() || 'Untitled script',
    doc,
    words: tokenize(doc).words.length,
    owner,
    updatedAt: Date.now(),
  };
  await d.put('scripts', script);
  changed('scripts');
  return script;
}

export async function deleteScript(id) {
  const d = await db();
  const tx = d.transaction(['scripts', 'drafts', 'files', 'tombstones'], 'readwrite');
  const script = await tx.objectStore('scripts').get(id);
  if (script && !mine(script)) return;
  tx.objectStore('scripts').delete(id);
  tx.objectStore('drafts').delete(id);
  tx.objectStore('files').delete(id);
  tx.objectStore('tombstones').put({ id, kind: 'scripts', owner: script?.owner ?? owner, fileName: script?.source?.name, at: Date.now() });
  await tx.done;
  changed('scripts');
}

export const saveFile = async (scriptId, file) => (await db()).put('files', { scriptId, blob: file, name: file.name });
export const getFile = async (scriptId) => ((await getScript(scriptId)) ? (await db()).get('files', scriptId) : undefined);

/* Drafts: saved as you type, cleared by Save */
// Drafts are kept per account: an unsaved new script of one person never opens for another.
const draftKey = (id) => (id === 'new' ? `new:${owner || 'guest'}` : id);
export const saveDraft = async (draft) => (await db()).put('drafts', { ...draft, id: draftKey(draft.id), realId: draft.id, owner, at: Date.now() });
export async function getDraft(id) {
  const draft = ifMine(await (await db()).get('drafts', draftKey(id)));
  return draft && { ...draft, id: draft.realId ?? id };
}
export const clearDraft = async (id) => (await db()).delete('drafts', draftKey(id));

/* Recordings */
export const listRecordings = async () => (await (await db()).getAll('recordings')).filter((r) => mine(r) && r.status === 'ready').sort((a, b) => b.createdAt - a.createdAt);
export const getRecording = async (id) => ifMine(await (await db()).get('recordings', id));
export async function getVideo(id) {
  if (!(await getRecording(id))) return undefined;
  return (await (await db()).get('videos', id))?.blob;
}

export async function updateRecording(id, patch) {
  const d = await db();
  const rec = await d.get('recordings', id);
  if (!rec || !mine(rec)) return null;
  const next = { ...rec, ...patch, updatedAt: Date.now() };
  await d.put('recordings', next);
  changed('recordings');
  return next;
}

export async function deleteRecording(id) {
  const d = await db();
  const tx = d.transaction(['recordings', 'videos', 'chunks', 'tombstones'], 'readwrite');
  const rec = await tx.objectStore('recordings').get(id);
  if (rec && !mine(rec)) return;
  tx.objectStore('recordings').delete(id);
  tx.objectStore('videos').delete(id);
  tx.objectStore('chunks').delete(chunkRange(id));
  if (rec?.status === 'ready') tx.objectStore('tombstones').put({ id, kind: 'recordings', owner: rec.owner ?? owner, at: Date.now() });
  await tx.done;
  changed('recordings');
}

/* A take in progress. Chunks go to disk every second, so a crash loses at most that. */
const chunkRange = (takeId) => IDBKeyRange.bound([takeId, 0], [takeId, Infinity]);

export async function beginTake(meta) {
  const take = { id: newId(), folder: '', trim: null, ...meta, owner, status: 'recording', createdAt: Date.now() };
  await (await db()).put('recordings', take);
  return take;
}

export const appendChunk = async (takeId, n, blob) => (await db()).put('chunks', { takeId, n, blob });
export const saveTakeProgress = async (id, patch) => {
  const d = await db();
  const rec = await d.get('recordings', id);
  if (rec) await d.put('recordings', { ...rec, ...patch });
};

/** Joins the chunks into one video. `memory` holds chunks that could not be written to disk. */
export async function finishTake(id, patch, memory = new Map()) {
  const d = await db();
  const rec = await d.get('recordings', id);
  const rows = await d.getAll('chunks', chunkRange(id));
  const parts = new Map(rows.map((r) => [r.n, r.blob]));
  memory.forEach((blob, n) => parts.set(n, blob));
  const ordered = [...parts.keys()].sort((a, b) => a - b).map((n) => parts.get(n));
  const blob = new Blob(ordered, { type: (rec?.mime || 'video/webm').split(';')[0] });
  const done = { ...rec, ...patch, status: 'ready', size: blob.size, updatedAt: Date.now() };
  if (!blob.size) throw new Error('The recording is empty. The camera may have stopped before any video was captured.');
  const tx = d.transaction(['recordings', 'videos', 'chunks'], 'readwrite');
  tx.objectStore('chunks').delete(chunkRange(id));
  tx.objectStore('videos').put({ id, blob });
  tx.objectStore('recordings').put(done);
  try {
    await tx.done;
  } catch (error) {
    error.blob = blob; // the caller can still offer a download
    throw error;
  }
  changed('recordings');
  return done;
}

export async function listInterrupted() {
  const d = await db();
  const open = (await d.getAll('recordings')).filter((r) => r.status === 'recording' && mine(r));
  const held = new Set(((await navigator.locks?.query())?.held || []).map((l) => l.name));
  const out = [];
  for (const r of open) {
    if (held.has(`take:${r.id}`)) continue;
    const n = await d.count('chunks', chunkRange(r.id));
    if (n) out.push({ ...r, chunks: n });
    else await d.delete('recordings', r.id);
  }
  return out;
}

/* Folders: taken from the items themselves, plus empty ones the user made */
export async function listFolders(kind) {
  const items = kind === 'scripts' ? await listScripts() : await listRecordings();
  const set = new Set(await kvGet(foldersKey(kind), []));
  for (const { folder } of items) {
    const parts = (folder || '').split('/').filter(Boolean);
    parts.forEach((_, i) => set.add(parts.slice(0, i + 1).join('/')));
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

export const cleanFolder = (s) => s.split('/').map((p) => p.trim()).filter(Boolean).join('/');

export async function addFolder(kind, path) {
  const clean = cleanFolder(path);
  if (!clean) return '';
  const all = new Set(await kvGet(foldersKey(kind), []));
  all.add(clean);
  await kvSet(foldersKey(kind), [...all]);
  changed(kind);
  return clean;
}

/** Removes a folder. Its contents move up to the parent folder. */
export async function removeFolder(kind, path) {
  const inside = (f) => f === path || f.startsWith(`${path}/`);
  const parent = path.split('/').slice(0, -1).join('/');
  const moved = (f) => [parent, f.slice(path.length + 1)].filter(Boolean).join('/');
  const all = await kvGet(foldersKey(kind), []);
  await kvSet(foldersKey(kind), all.filter((f) => !inside(f)));
  const items = kind === 'scripts' ? await listScripts() : await listRecordings();
  for (const it of items.filter((i) => inside(i.folder || ''))) {
    if (kind === 'scripts') await saveScript({ id: it.id, folder: moved(it.folder) });
    else await updateRecording(it.id, { folder: moved(it.folder) });
  }
  changed(kind);
}
