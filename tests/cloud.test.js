// Accounts on every device, end to end: the real server route (api/cloud.js) and the real app
// code (cloud.js, sync.js, repo.js), with Vercel Blob replaced by an in-memory store.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { Readable } from 'node:stream';
import { beforeAll, beforeEach, expect, it, vi } from 'vitest';

/* An in-memory private Blob store that behaves like the real one for what the server uses. */
const files = new Map(); // path -> { body, etag, size }
let n = 0;
const fakeStore = {
  async get(path) {
    const f = files.get(path);
    if (!f) return null;
    return { statusCode: 200, stream: new Blob([f.body]).stream(), blob: { etag: f.etag } };
  },
  async put(path, body, o) {
    const f = files.get(path);
    if (f && o.allowOverwrite === false) throw Object.assign(new Error('This blob already exists'), { name: 'BlobError' });
    if (o.ifMatch && (!f || f.etag !== o.ifMatch)) throw Object.assign(new Error('Precondition failed'), { name: 'BlobPreconditionFailedError' });
    files.set(path, { body, etag: `e${++n}`, size: body.length });
    return { pathname: path };
  },
  async del(path) { files.delete(path); },
  async list({ prefix }) {
    return { blobs: [...files].filter(([k]) => k.startsWith(prefix)).map(([pathname, f]) => ({ pathname, size: f.size })), hasMore: false };
  },
  async issueSignedToken(o) { return o; },
  async presignUrl(token, o) { return { presignedUrl: `fake://${o.pathname}` }; },
  async uploadPermission(body, allow) {
    await allow(body.payload.pathname);
    return { presignedUrlPayload: { ok: true } };
  },
};

let handler;
let ip = 0;
/** Calls the server route the way Vercel does. */
function serve(body, headers = {}) {
  return new Promise((done) => {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    Object.assign(req, { method: 'POST', headers: { origin: 'https://p9.app', host: 'p9.app', 'x-forwarded-for': `10.9.0.${ip++ % 250}`, ...headers } });
    const res = { setHeader() {}, status(c) { this.code = c; return this; }, json(o) { done({ status: this.code, body: o }); } };
    handler(req, res);
  });
}

// The browser's fetch, pointed at the route; file links read the fake store.
globalThis.fetch = async (url, init = {}) => {
  if (String(url).startsWith('fake://')) {
    const f = files.get(String(url).slice(7));
    return new Response(f ? f.body : null, { status: f ? 200 : 404 });
  }
  if (!init.method) return new Response(JSON.stringify({ on: true }), { status: 200 });
  const r = await serve(JSON.parse(init.body), { authorization: init.headers?.Authorization || '' });
  return new Response(JSON.stringify(r.body), { status: r.status });
};
// Uploads: ask the route for permission (it checks the account and the path), then store.
vi.mock('@vercel/blob/client', () => ({
  uploadPresigned: async (pathname, blob, o) => {
    const r = await serve({ type: 'blob.generate-presigned-url', payload: { pathname, multipart: false } }, { authorization: o.headers.Authorization });
    if (r.status !== 200) throw new Error(r.body.error);
    files.set(pathname, { body: Buffer.from(await blob.arrayBuffer()), etag: `e${++n}`, size: blob.size });
    o.onUploadProgress?.({ loaded: blob.size, total: blob.size });
    return { pathname };
  },
}));

beforeAll(async () => {
  (await import('../api/_lib/store.js')).useStore(fakeStore);
  handler = (await import('../api/cloud.js')).default;
});
beforeEach(() => files.clear());

const store = {};
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] };

/** A phone or computer: its own browser storage, the app's modules loaded fresh. */
const disks = {};
async function device(name) {
  globalThis.indexedDB = disks[name] ||= new IDBFactory();
  for (const k of Object.keys(store)) delete store[k];
  vi.resetModules();
  const cloud = await import('../src/modules/storage/cloud.js');
  const repo = await import('../src/modules/storage/repo.js');
  const sync = await import('../src/modules/storage/sync.js');
  const settle = async () => { while (sync.backingUp()) await new Promise((r) => setTimeout(r, 5)); };
  const syncNow = async () => {
    const who = cloud.cloudAccount();
    repo.setOwner(who.uid);
    await sync.startSync(who.uid, () => {}, cloud.cloudSdk);
    await settle();
    sync.stopSync();
  };
  return { cloud, repo, sync, syncNow };
}

async function record(repo, name) {
  const take = await repo.beginTake({ name, duration: 2 });
  await repo.appendChunk(take.id, 0, new Blob(['the-video'], { type: 'video/webm' }));
  return repo.finishTake(take.id, { duration: 2 });
}

it('one account, made on the phone, opens with everything on the computer', async () => {
  const phone = await device('phone');
  const sam = await phone.cloud.createCloud('Sam', 'Sam@7mps.in', 'Prompter9x', '98765 43210');
  phone.repo.setOwner(sam.uid);
  await phone.repo.saveScript({ title: 'Launch speech' });
  const rec = await record(phone.repo, 'Take one');
  await phone.syncNow(); // details up, video uploaded by itself
  await phone.syncNow(); // the video's place goes up too

  // Nothing readable is kept in plain text on the server.
  const saved = [...files].find(([k]) => k.startsWith('accounts/'))[1].body;
  expect(saved.includes('Prompter9x') || saved.includes('9876543210')).toBe(false);

  const pc = await device('pc');
  await expect(pc.cloud.signInCloud('sam@7mps.in', 'wrong-password')).rejects.toThrow('do not match');
  const again = await pc.cloud.signInCloud('sam@7mps.in', 'Prompter9x');
  expect(again.uid).toBe(sam.uid);
  await pc.syncNow();
  expect((await pc.repo.listScripts()).map((s) => s.title)).toEqual(['Launch speech']);
  const recs = await pc.repo.listRecordings();
  expect(recs.map((r) => r.name)).toEqual(['Take one']);
  expect(await (await pc.sync.downloadVideo(recs[0])).text()).toBe('the-video');
  expect(await pc.sync.cloudVideoUrl(recs[0].cloudPath)).toBe(`fake://users/${sam.uid}/videos/${rec.id}`);

  // Deleting on the computer deletes it on the phone too.
  await pc.repo.deleteRecording(rec.id);
  await pc.syncNow();
  const phone2 = await device('phone');
  await phone2.cloud.signInCloud('sam@7mps.in', 'Prompter9x');
  await phone2.syncNow();
  expect(await phone2.repo.listRecordings()).toEqual([]);
  expect(files.has(`users/${sam.uid}/videos/${rec.id}`)).toBe(false);
});

it('a different account sees nothing of the first one, even on the same device', async () => {
  const phone = await device('shared');
  const sam = await phone.cloud.createCloud('Sam', 'sam@7mps.in', 'Prompter9x', '9876543210');
  phone.repo.setOwner(sam.uid);
  await phone.repo.saveScript({ title: 'Sam only' });
  const rec = await record(phone.repo, 'Sam take');
  await phone.syncNow();
  await phone.syncNow();
  const samToken = phone.cloud.cloudAccount().token;

  const same = await device('shared');
  const priya = await same.cloud.createCloud('Priya', 'priya@7mps.in', 'Another123', '9000000001');
  await same.syncNow();
  expect(await same.repo.listScripts()).toEqual([]);
  expect(await same.repo.listRecordings()).toEqual([]);

  // Asking the server directly for Sam's things with Priya's session is refused.
  const auth = { authorization: `Bearer ${same.cloud.cloudAccount().token}` };
  expect((await serve({ action: 'fileurl', path: `users/${sam.uid}/videos/${rec.id}` }, auth)).status).toBe(403);
  expect((await serve({ action: 'delfile', path: `users/${sam.uid}/videos/${rec.id}` }, auth)).status).toBe(403);
  const theirs = await serve({ type: 'blob.generate-presigned-url', payload: { pathname: `users/${sam.uid}/videos/x` } }, auth);
  expect(theirs.status).toBe(403);
  expect(Object.keys((await serve({ action: 'list', kind: 'scripts' }, auth)).body.items)).toEqual([]);
  expect(priya.uid).not.toBe(sam.uid);
  // A made-up or missing session gets nothing.
  expect((await serve({ action: 'list', kind: 'scripts' }, { authorization: 'Bearer nonsense' })).status).toBe(401);
  expect((await serve({ action: 'list', kind: 'scripts' }, { authorization: `Bearer ${samToken}` })).body.items).toBeTruthy();
  // The same email cannot be taken twice.
  await expect(same.cloud.createCloud('Xavier', 'SAM@7mps.in', 'whatever12', '9111111111')).rejects.toThrow('already has an account');
});

it('forgot password: email and phone must match; the new password signs other devices out', async () => {
  const phone = await device('a');
  await phone.cloud.createCloud('Sam', 'sam@7mps.in', 'Prompter9x', '9876543210');
  const oldToken = phone.cloud.cloudAccount().token;
  const pc = await device('b');
  await expect(pc.cloud.checkCloud('sam@7mps.in', '9000000000')).rejects.toThrow('do not match');
  const { note, name } = await pc.cloud.checkCloud('sam@7mps.in', '+91 98765 43210');
  expect(name).toBe('Sam');
  await pc.cloud.resetCloud(note, 'Fresh2027pass');
  await expect(pc.cloud.resetCloud(note, 'Again2027pass')).rejects.toThrow('already used');
  await expect(pc.cloud.signInCloud('sam@7mps.in', 'Prompter9x')).rejects.toThrow('do not match');
  await pc.cloud.signInCloud('sam@7mps.in', 'Fresh2027pass');
  expect((await serve({ action: 'me' }, { authorization: `Bearer ${oldToken}` })).status).toBe(401);
});
