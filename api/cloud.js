// Accounts and each person's data, kept in the app's private Vercel Blob store.
//
//   GET                       → { on }   whether the cloud is connected
//   create / signin           → a session for the account (works on any number of devices)
//   verify / reset            → "Forgot password": email + phone number, then a new password
//   me                        → checks a session is still good
//   list / set                → the account's scripts, recordings and settings
//   fileurl / delfile         → read link for, or removal of, one of the account's files
//   blob.generate-presigned-url → permission to upload one of the account's files
//
// Every data request carries the session, and every path is built from the session's account,
// so one account can never read or change another's things.
import { createHmac, randomBytes, scrypt as scryptCb, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { readJson, same, sameSite, secure, tooMany } from './_lib/guard.js';
import { readFile, writeFile, updateFile, removeFile, sizeOf, readLink, uploadPermission, storeReady } from './_lib/store.js';

const scrypt = promisify(scryptCb);
export const googleClient = () => (/^[\w.-]+\.apps\.googleusercontent\.com$/.test(process.env.GOOGLE_CLIENT_ID || '') ? process.env.GOOGLE_CLIENT_ID : '');
const MIN_PASSWORD = 8;
const SESSION_DAYS = 180;
const RESET_MINUTES = 10;
const CLOUD_LIMIT = 50 * 1024 ** 3; // 50 GB of videos and documents per account
const FILE_LIMIT = 5 * 1024 ** 3; // one recording
const KINDS = new Set(['scripts', 'recordings', 'settings']);
const MAX_BODY = 4 * 1024 * 1024;

const fail = (status, message) => Object.assign(new Error(message), { status, public: true });
export const cleanEmail = (email) => String(email || '').trim().toLowerCase();
const digits = (phone) => String(phone || '').replace(/\D/g, '').slice(-10);
export const emailKey = (email) => createHash('sha256').update(cleanEmail(email)).digest('hex');
export const accountPath = (key) => `accounts/${key}.json`;
const dataPath = (uid, kind) => `users/${uid}/data/${kind}.json`;

/* The key that signs sessions. Kept in the store itself, made once, so nothing needs setting up. */
let keyCache;
async function signingKey() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (keyCache) return keyCache;
  const saved = await readFile('system/session-key.json');
  if (saved?.data?.key) return (keyCache = saved.data.key);
  const key = randomBytes(32).toString('hex');
  try {
    await writeFile('system/session-key.json', { key }, { create: true });
    return (keyCache = key);
  } catch (error) {
    if (!error.clash) throw error;
    return (keyCache = (await readFile('system/session-key.json')).data.key); // another copy made it first
  }
}
const sign = async (text) => createHmac('sha256', await signingKey()).update(text).digest('base64url');
export async function seal(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${await sign(body)}`;
}
export async function unseal(token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig || !same(sig, await sign(body))) return null;
  try {
    const out = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return out.x > Date.now() ? out : null;
  } catch {
    return null;
  }
}

async function hash(secret, salt) {
  return (await scrypt(String(secret), Buffer.from(salt, 'hex'), 64, { N: 16384, r: 8, p: 1 })).toString('hex');
}
export const newSalt = () => randomBytes(16).toString('hex');

const session = (acc) => seal({ u: acc.uid, e: acc.key, v: acc.v, x: Date.now() + SESSION_DAYS * 86400e3 });
const reply = async (acc) => ({ token: await session(acc), uid: acc.uid, email: acc.email, name: acc.name });

/** The account a request belongs to. A password change signs out every other device. */
async function who(req) {
  const s = await unseal(String(req.headers.authorization || '').replace(/^Bearer /, ''));
  if (!s) throw fail(401, 'Please sign in again.');
  const acc = (await readFile(accountPath(s.e)))?.data;
  if (!acc || acc.uid !== s.u || acc.v !== s.v) throw fail(401, 'Your password was changed. Sign in again with the new one.');
  return acc;
}

/** Only the account's own files, with plain names. */
function ownFile(uid, path) {
  const p = String(path || '');
  const ok = p.startsWith(`users/${uid}/`) && /^users\/[\w-]+\/(videos\/[\w-]+|documents\/[\w-]+\/[^/\\]{1,200})$/.test(p) && !p.includes('..');
  if (!ok) throw fail(403, 'Not allowed.');
  return p;
}

/** Newest edit wins, item by item. Deletions stay as small markers so other devices remove them too. */
function merge(current, incoming) {
  const out = { ...(current || {}) };
  for (const [id, item] of Object.entries(incoming || {})) {
    if (!/^[\w-]{1,80}$/.test(id) || !item || typeof item !== 'object') continue;
    const before = out[id];
    if (!before || (Number(item.updatedAt) || 0) >= (Number(before.updatedAt) || 0)) out[id] = item;
  }
  return out;
}

export default async function handler(req, res) {
  secure(res);
  try {
    // `google`: the Google client ID when Continue with Google is set up (it is not a secret).
    if (req.method === 'GET') return res.status(200).json({ on: storeReady(), google: storeReady() && googleClient() ? googleClient() : '' });
    if (req.method !== 'POST') throw fail(405, 'Not allowed.');
    if (!sameSite(req)) throw fail(403, 'Not allowed.');
    if (!storeReady()) throw fail(503, 'Accounts are not connected yet.');
    const body = await readJson(req, MAX_BODY);

    if (body.type === 'blob.generate-presigned-url') {
      if (tooMany(req, 'cloud:upload', { limit: 120, perSeconds: 60 })) throw fail(429, 'Too many uploads at once. Wait a minute.');
      const acc = await who(req);
      const out = await uploadPermission(req, body, async (pathname) => {
        ownFile(acc.uid, pathname);
        if ((await sizeOf(`users/${acc.uid}/`)) > CLOUD_LIMIT) throw fail(413, 'Your 50 GB of cloud storage is full. Delete some videos first.');
      }, FILE_LIMIT);
      return res.status(200).json(out);
    }

    const action = String(body.action || '');

    if (action === 'create') {
      if (tooMany(req, 'cloud:create', { limit: 8, perSeconds: 900 })) throw fail(429, 'Too many tries. Wait 15 minutes and try again.');
      const email = cleanEmail(body.email);
      const name = String(body.username || '').trim().slice(0, 40);
      const phone = digits(body.phone);
      const password = String(body.password || '');
      if (name.length < 2) throw fail(400, 'Enter a user name.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw fail(400, 'Enter a valid email address.');
      if (phone.length !== 10) throw fail(400, 'Enter a 10-digit phone number.');
      if (password.length < MIN_PASSWORD) throw fail(400, `Use at least ${MIN_PASSWORD} characters for the password.`);
      const key = emailKey(email);
      const salt = newSalt();
      const phoneSalt = newSalt();
      const acc = {
        key, uid: `u${randomBytes(12).toString('hex')}`, email, name, v: 1, createdAt: Date.now(),
        salt, pass: await hash(password, salt), phoneSalt, phone: await hash(phone, phoneSalt),
      };
      try {
        await writeFile(accountPath(key), acc, { create: true });
      } catch (error) {
        if (error.clash) throw fail(409, 'This email already has an account. Sign in instead.');
        throw error;
      }
      return res.status(200).json(await reply(acc));
    }

    if (action === 'signin') {
      if (tooMany(req, 'cloud:signin', { limit: 10, perSeconds: 300 })) throw fail(429, 'Too many tries. Wait 5 minutes and try again.');
      const acc = (await readFile(accountPath(emailKey(body.email))))?.data;
      // The same answer for a wrong email and a wrong password, so neither can be found out.
      // An account made with Google has no password: it gets the same answer too.
      if (!acc || !acc.pass || !same(acc.pass, await hash(body.password || '', acc.salt))) throw fail(400, 'That email and password do not match an account. If you joined with Google, use Continue with Google.');
      return res.status(200).json(await reply(acc));
    }

    // After "Continue with Google" (api/google.js): a two-minute note becomes a session.
    // `isNew` tells the app this account was just made, so it shows the first-time tips.
    if (action === 'handoff') {
      if (tooMany(req, 'cloud:handoff', { limit: 20, perSeconds: 300 })) throw fail(429, 'Too many tries. Wait 5 minutes and try again.');
      const note = await unseal(body.note);
      if (!note?.g) throw fail(400, 'This Google sign-in ran out. Press Continue with Google again.');
      const acc = (await readFile(accountPath(note.e)))?.data;
      if (!acc || acc.v !== note.v) throw fail(400, 'This Google sign-in ran out. Press Continue with Google again.');
      return res.status(200).json({ ...(await reply(acc)), isNew: note.n === 1 });
    }

    if (action === 'verify') {
      if (tooMany(req, 'cloud:verify', { limit: 5, perSeconds: 900 })) throw fail(429, 'Too many tries. Wait 15 minutes and try again.');
      const phone = digits(body.phone);
      if (!cleanEmail(body.email).includes('@') || phone.length !== 10) throw fail(400, 'Enter your email and your 10-digit phone number.');
      const acc = (await readFile(accountPath(emailKey(body.email))))?.data;
      if (!acc || !acc.phone || !same(acc.phone, await hash(phone, acc.phoneSalt))) throw fail(400, 'That email and phone number do not match an account. If you joined with Google, use Continue with Google.');
      const note = await seal({ e: acc.key, v: acc.v, x: Date.now() + RESET_MINUTES * 60e3, r: 1 });
      return res.status(200).json({ note, name: acc.name });
    }

    if (action === 'reset') {
      if (tooMany(req, 'cloud:reset', { limit: 10, perSeconds: 900 })) throw fail(429, 'Too many tries. Wait 15 minutes and try again.');
      const note = await unseal(body.note);
      if (!note?.r) throw fail(400, 'This reset has run out. Check your email and phone number again.');
      const password = String(body.password || '');
      if (password.length < MIN_PASSWORD) throw fail(400, `Use at least ${MIN_PASSWORD} characters for the password.`);
      const salt = newSalt();
      const pass = await hash(password, salt);
      let used = false;
      const acc = await updateFile(accountPath(note.e), (now) => {
        // A note works once: the version moves on with the new password.
        if (!now || now.v !== note.v) {
          used = true;
          return now;
        }
        return { ...now, salt, pass, v: now.v + 1 };
      });
      if (used || !acc) throw fail(400, 'This reset was already used. Start again.');
      return res.status(200).json({ ok: true, email: acc.email });
    }

    // Everything below belongs to the signed-in account.
    if (tooMany(req, 'cloud:data', { limit: 600, perSeconds: 60 })) throw fail(429, 'Too many requests. Wait a minute.');
    const acc = await who(req);

    if (action === 'me') return res.status(200).json({ uid: acc.uid, email: acc.email, name: acc.name });

    if (action === 'list') {
      if (!KINDS.has(body.kind)) throw fail(400, 'Unknown request.');
      const file = await readFile(dataPath(acc.uid, body.kind));
      return res.status(200).json({ items: file?.data || {} });
    }

    if (action === 'set') {
      if (!KINDS.has(body.kind) || !body.items || typeof body.items !== 'object') throw fail(400, 'Unknown request.');
      await updateFile(dataPath(acc.uid, body.kind), (now) => merge(now, body.items));
      return res.status(200).json({ ok: true });
    }

    if (action === 'fileurl') return res.status(200).json({ url: await readLink(ownFile(acc.uid, body.path)) });

    if (action === 'delfile') {
      await removeFile(ownFile(acc.uid, body.path)).catch(() => {});
      return res.status(200).json({ ok: true });
    }

    throw fail(400, 'Unknown request.');
  } catch (error) {
    const status = error.status || 500;
    if (!error.public) console.error(error);
    return res.status(status).json({ error: error.public ? error.message : 'Something went wrong. Try again.' });
  }
}