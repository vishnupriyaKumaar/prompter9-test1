// Runs the sync code for two devices against an in-memory stand-in for Firebase.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, expect, it, vi } from 'vitest';

const cloud = { docs: new Map(), files: new Map() };
const fakeSdk = {
  store: {}, bucket: {},
  fs: {
    doc: (base, ...p) => [base.path, ...p].filter(Boolean).join('/'),
    collection: (_, ...p) => ({ path: p.join('/') }),
    getDocs: async (c) => ({ docs: [...cloud.docs].filter(([k]) => k.startsWith(`${c.path}/`)).map(([k, v]) => ({ id: k.split('/').pop(), data: () => structuredClone(v) })) }),
    getDoc: async (k) => ({ exists: () => cloud.docs.has(k), data: () => structuredClone(cloud.docs.get(k)) }),
    setDoc: async (k, v) => {
      const nested = (x, inArray) => (Array.isArray(x) ? inArray || x.some((y) => nested(y, true)) : x && typeof x === 'object' ? Object.values(x).some((y) => nested(y, false)) : false);
      if (nested(v, false)) throw new Error('Firestore does not allow nested arrays');
      cloud.docs.set(k, structuredClone(v));
    },
  },
  st: {
    ref: (_, path) => path,
    uploadBytes: async (path, blob) => cloud.files.set(path, blob),
    uploadBytesResumable: (path, blob) => ({
      cancel() {},
      on(_, progress, _fail, done) {
        setTimeout(() => { progress({ bytesTransferred: blob.size, totalBytes: blob.size }); cloud.files.set(path, blob); done(); }, 1);
      },
    }),
    getBlob: async (path) => cloud.files.get(path),
    deleteObject: async (path) => {
      if (!cloud.files.delete(path)) throw Object.assign(new Error('none'), { code: 'storage/object-not-found' });
    },
  },
};
vi.mock('../src/modules/storage/firebase.js', () => ({ firebase: async () => fakeSdk }));

const disks = {};
async function device(name, uid = 'sam') {
  globalThis.indexedDB = disks[name] ||= new IDBFactory();
  vi.resetModules();
  const repo = await import('../src/modules/storage/repo.js');
  const sync = await import('../src/modules/storage/sync.js');
  await (await import('../src/modules/storage/db.js')).db();
  repo.setOwner(uid);
  const settle = async () => { while (sync.backingUp()) await new Promise((r) => setTimeout(r, 5)); };
  return { repo, sync: async () => { await sync.startSync(uid, () => {}); await settle(); sync.stopSync(); }, cloudSync: sync };
}
const doc = (text) => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] });
const tick = () => new Promise((r) => setTimeout(r, 5));
beforeEach(() => { cloud.docs.clear(); cloud.files.clear(); for (const k in disks) delete disks[k]; });

it('copies scripts and documents, lets the newest edit win, and carries deletions across', async () => {
  let a = await device('A');
  const s = await a.repo.saveScript({ title: 'One', doc: doc('hello there'), source: { name: 'one.txt' } });
  await a.repo.saveFile(s.id, new File(['hello there'], 'one.txt'));
  await a.sync();
  expect([...cloud.files.keys()]).toEqual([`users/sam/documents/${s.id}/one.txt`]);

  const b = await device('B');
  await b.sync();
  expect((await b.repo.listScripts()).map((x) => [x.title, x.words, x.doc])).toEqual([['One', 2, doc('hello there')]]);
  await tick();
  await b.repo.saveScript({ id: s.id, title: 'One, edited' });
  await b.sync();

  a = await device('A');
  await a.sync();
  expect((await a.repo.getScript(s.id)).title).toBe('One, edited');
  await tick();
  await a.repo.deleteScript(s.id);
  await a.sync();
  expect(cloud.files.size).toBe(0);

  const b2 = await device('B');
  await b2.sync();
  expect(await b2.repo.listScripts()).toEqual([]);
});

it('keeps one person’s scripts out of another’s account on a shared browser', async () => {
  const a = await device('A', 'sam');
  await a.repo.saveScript({ title: 'Private' });
  await a.sync();
  const other = await device('A', 'guest');
  expect(await other.repo.listScripts()).toEqual([]);
  await other.sync();
  expect([...cloud.docs.keys()].filter((k) => k.startsWith('users/guest/scripts'))).toEqual([]);
});

async function record(repo, name) {
  const take = await repo.beginTake({ name, duration: 2 });
  await repo.appendChunk(take.id, 0, new Blob(['video-bytes'], { type: 'video/webm' }));
  return repo.finishTake(take.id, { duration: 2 });
}

it('a recording made on the phone is in the account on the computer, and plays there', async () => {
  const phone = await device('phone', 'sam');
  const rec = await record(phone.repo, 'Take on phone');
  await phone.sync(); // details go up and the video is uploaded by itself
  await phone.sync(); // the cloud copy's address goes up too
  expect([...cloud.files.keys()]).toContain(`users/sam/videos/${rec.id}`);

  const pc = await device('pc', 'sam');
  await pc.sync();
  const there = await pc.repo.listRecordings();
  expect(there.map((r) => r.name)).toEqual(['Take on phone']);
  expect(there[0].cloudPath).toBe(`users/sam/videos/${rec.id}`);
  const blob = await pc.cloudSync.downloadVideo(there[0]);
  expect(await blob.text()).toBe('video-bytes');
});

it('another account on the same phone or computer sees none of the first account’s work', async () => {
  const a = await device('shared', 'sam');
  await a.repo.saveScript({ title: 'Sam’s script' });
  const rec = await record(a.repo, 'Sam’s take');
  await a.repo.saveDraft({ id: 'new', title: 'Sam unsaved', doc: doc('x') });
  await a.sync();
  await a.sync();

  const b = await device('shared', 'priya');
  expect(await b.repo.listScripts()).toEqual([]);
  expect(await b.repo.listRecordings()).toEqual([]);
  expect(await b.repo.getRecording(rec.id)).toBeUndefined();
  expect(await b.repo.getVideo(rec.id)).toBeUndefined();
  expect(await b.repo.getDraft('new')).toBeUndefined();
  await b.repo.deleteRecording(rec.id); // refused quietly
  await b.sync();
  expect([...cloud.docs.keys()].some((k) => k.startsWith('users/priya/'))).toBe(false);

  const nobody = await device('shared', null);
  expect(await nobody.repo.listScripts()).toEqual([]);

  const back = await device('shared', 'sam');
  expect((await back.repo.listRecordings()).map((r) => r.name)).toEqual(['Sam’s take']);
  expect((await back.repo.getDraft('new')).title).toBe('Sam unsaved');
});

it('work made before accounts goes to the first account that signs in on that device, and to nobody else', async () => {
  const old = await device('old', null);
  const d = await (await import('../src/modules/storage/db.js')).db();
  await d.put('scripts', { id: 'legacy', title: 'Old script', doc: doc('old'), createdAt: 1, updatedAt: 1 });
  expect(await old.repo.listScripts()).toEqual([]);
  const sam = await device('old', 'sam');
  await sam.repo.claimOldWork('sam');
  expect((await sam.repo.listScripts()).map((s) => s.title)).toEqual(['Old script']);
  const priya = await device('old', 'priya');
  await priya.repo.claimOldWork('priya');
  expect(await priya.repo.listScripts()).toEqual([]);
});
