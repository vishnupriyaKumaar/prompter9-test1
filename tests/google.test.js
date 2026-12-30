// "Continue with Google" end to end: the real routes (api/google.js and api/cloud.js), a stand-in
// Google that signs real RS256 tokens, and Vercel Blob replaced by an in-memory store.
import { createSign, generateKeyPairSync } from 'node:crypto';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, expect, it } from 'vitest';

const CLIENT = '123-abc.apps.googleusercontent.com';
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', alg: 'RS256', use: 'sig' };
const { privateKey: otherKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(claims, key = privateKey, kid = 'k1') {
  const head = b64({ alg: 'RS256', kid, typ: 'JWT' });
  const body = b64({ iss: 'https://accounts.google.com', aud: CLIENT, exp: Math.floor(Date.now() / 1000) + 600, email_verified: true, ...claims });
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(key).toString('base64url');
  return `${head}.${body}.${sig}`;
}

const files = new Map();
let n = 0;
const fakeStore = {
  async get(path) {
    const f = files.get(path);
    return f ? { statusCode: 200, stream: new Blob([f.body]).stream(), blob: { etag: f.etag } } : null;
  },
  async put(path, body, o) {
    const f = files.get(path);
    if (f && o.allowOverwrite === false) throw Object.assign(new Error('This blob already exists'), { name: 'BlobError' });
    if (o.ifMatch && (!f || f.etag !== o.ifMatch)) throw Object.assign(new Error('Precondition failed'), { name: 'BlobPreconditionFailedError' });
    files.set(path, { body, etag: `e${++n}`, size: body.length });
    return { pathname: path };
  },
  async del(path) { files.delete(path); },
  async list({ prefix }) { return { blobs: [...files].filter(([k]) => k.startsWith(prefix)).map(([pathname, f]) => ({ pathname, size: f.size })), hasMore: false }; },
};

let google;
let cloud;
let ip = 0;
const realFetch = globalThis.fetch;

/** Calls a route the way Vercel does and collects the reply. */
function call(handler, { method = 'POST', body = '', headers = {}, url = '/api/google' } = {}) {
  return new Promise((done) => {
    const req = Readable.from(body ? [Buffer.from(body)] : []);
    Object.assign(req, { method, url, headers: { host: 'p9.app', origin: 'https://p9.app', 'x-forwarded-for': `10.7.0.${ip++ % 250}`, ...headers } });
    const out = { headers: {} };
    const res = {
      setHeader(k, v) { out.headers[k.toLowerCase()] = v; },
      set statusCode(c) { out.status = c; },
      get statusCode() { return out.status; },
      status(c) { out.status = c; return this; },
      json(o) { done({ ...out, body: o }); },
      end() { done(out); },
    };
    handler(req, res);
  });
}

/** Starts sign-in and answers as Google would, with the claims given. */
async function roundTrip(claims, { tamper } = {}) {
  const start = await call(google, { method: 'GET' });
  expect(start.status).toBe(303);
  const to = new URL(start.headers.location);
  const cookie = start.headers['set-cookie'].split(';')[0];
  const state = to.searchParams.get('state');
  const nonce = to.searchParams.get('nonce');
  const id = token({ nonce, ...claims });
  const form = new URLSearchParams({ id_token: tamper?.token || id, state: tamper?.state || state }).toString();
  const answer = await call(google, { body: form, headers: { cookie: tamper?.cookie ?? cookie, origin: 'https://accounts.google.com', 'content-type': 'application/x-www-form-urlencoded' } });
  return { start, to, answer };
}
const noteOf = (answer) => decodeURIComponent(/[?&]google=([^&]+)/.exec(answer.headers.location)?.[1] || '');
const errorOf = (answer) => decodeURIComponent(/google_error=([^&]+)/.exec(answer.headers.location)?.[1] || '');

beforeAll(async () => {
  process.env.GOOGLE_CLIENT_ID = CLIENT;
  process.env.SESSION_SECRET = 'test-session-secret-that-is-long-enough';
  (await import('../api/_lib/store.js')).useStore(fakeStore);
  google = (await import('../api/google.js')).default;
  cloud = (await import('../api/cloud.js')).default;
  globalThis.fetch = async (url) => {
    if (String(url).includes('oauth2/v3/certs')) return new Response(JSON.stringify({ keys: [jwk] }), { headers: { 'cache-control': 'max-age=600' } });
    throw new Error(`unexpected fetch ${url}`);
  };
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

it('says Continue with Google is set up, with the client ID only', async () => {
  const r = await call(cloud, { method: 'GET' });
  expect(r.body).toEqual({ on: true, google: CLIENT });
});

it('sends the browser to Google with a state, a nonce and a cookie that ties them to it', async () => {
  const { start, to } = await roundTrip({ sub: 's0', email: 'zero@gmail.com' });
  expect(to.origin + to.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
  expect(to.searchParams.get('client_id')).toBe(CLIENT);
  expect(to.searchParams.get('redirect_uri')).toBe('https://p9.app/api/google');
  expect(to.searchParams.get('response_type')).toBe('id_token');
  expect(to.searchParams.get('response_mode')).toBe('form_post');
  expect(start.headers['set-cookie']).toMatch(/HttpOnly; SameSite=None; Secure/);
});

it('makes an account on the first Google sign-in, then signs the same person in on any device', async () => {
  const { answer } = await roundTrip({ sub: 'g-1', email: 'Priya@Gmail.com', name: 'Priya K' });
  expect(answer.status).toBe(303);
  const first = await call(cloud, { body: JSON.stringify({ action: 'handoff', note: noteOf(answer) }) });
  expect(first.status).toBe(200);
  expect(first.body).toMatchObject({ email: 'priya@gmail.com', name: 'Priya K' });

  const again = await roundTrip({ sub: 'g-1', email: 'priya@gmail.com' });
  const second = await call(cloud, { body: JSON.stringify({ action: 'handoff', note: noteOf(again.answer) }) });
  expect(second.body.uid).toBe(first.body.uid); // the same account

  const me = await call(cloud, { body: JSON.stringify({ action: 'me' }), headers: { authorization: `Bearer ${second.body.token}` } });
  expect(me.body.email).toBe('priya@gmail.com');
  // A Google account has no password, so a password never opens it.
  const pw = await call(cloud, { body: JSON.stringify({ action: 'signin', email: 'priya@gmail.com', password: 'anything123' }) });
  expect(pw.status).toBe(400);
});

it('joins Google to an email account with the same address, keeping its scripts', async () => {
  const made = await call(cloud, { body: JSON.stringify({ action: 'create', username: 'Sam', email: 'sam@7mps.in', password: 'Passw0rd!long', phone: '9876543210' }) });
  const { answer } = await roundTrip({ sub: 'g-sam', email: 'sam@7mps.in' });
  const viaGoogle = await call(cloud, { body: JSON.stringify({ action: 'handoff', note: noteOf(answer) }) });
  expect(viaGoogle.body.uid).toBe(made.body.uid);
  const pw = await call(cloud, { body: JSON.stringify({ action: 'signin', email: 'sam@7mps.in', password: 'Passw0rd!long' }) });
  expect(pw.status).toBe(200); // the password still works too
  const otherGoogle = await roundTrip({ sub: 'g-someone-else', email: 'sam@7mps.in' });
  expect(errorOf(otherGoogle.answer)).toMatch(/different Google account/);
});

it('refuses forged, foreign, expired, unconfirmed and replayed answers', async () => {
  expect(errorOf((await roundTrip({ sub: 'x', email: 'x@gmail.com' }, { tamper: { token: token({ sub: 'x', email: 'x@gmail.com', nonce: 'n' }, otherKey) } })).answer)).toMatch(/could not sign you in|signature/i);
  expect(errorOf((await roundTrip({ sub: 'x', email: 'x@gmail.com', aud: 'other.apps.googleusercontent.com' })).answer)).toMatch(/another app/);
  expect(errorOf((await roundTrip({ sub: 'x', email: 'x@gmail.com', exp: 1000 })).answer)).toMatch(/run out/);
  expect(errorOf((await roundTrip({ sub: 'x', email: 'x@gmail.com', email_verified: false })).answer)).toMatch(/confirmed email/);
  expect(errorOf((await roundTrip({ sub: 'x', email: 'x@gmail.com', iss: 'https://evil.example' })).answer)).toMatch(/not from Google/);
  expect(errorOf((await roundTrip({ sub: 'x', email: 'x@gmail.com' }, { tamper: { state: 'wrong' } })).answer)).toMatch(/ran out/);
  expect(errorOf((await roundTrip({ sub: 'x', email: 'x@gmail.com' }, { tamper: { cookie: '' } })).answer)).toMatch(/ran out/);
  // A token made for another sign-in (another nonce) is refused.
  const a = await call(google, { method: 'GET' });
  const b = await call(google, { method: 'GET' });
  const stateB = new URL(b.headers.location).searchParams.get('state');
  const nonceA = new URL(a.headers.location).searchParams.get('nonce');
  const swapped = await call(google, {
    body: new URLSearchParams({ id_token: token({ sub: 'x', email: 'x@gmail.com', nonce: nonceA }), state: stateB }).toString(),
    headers: { cookie: b.headers['set-cookie'].split(';')[0] },
  });
  expect(errorOf(swapped)).toMatch(/does not belong/);
  // The two-minute note cannot be made up.
  const fake = await call(cloud, { body: JSON.stringify({ action: 'handoff', note: 'eyJnIjoxfQ.bad' }) });
  expect(fake.status).toBe(400);
});

it('says so plainly when someone cancels at Google', async () => {
  const start = await call(google, { method: 'GET' });
  const answer = await call(google, { body: 'error=access_denied', headers: { cookie: start.headers['set-cookie'].split(';')[0] } });
  expect(errorOf(answer)).toBe('Google sign-in was cancelled.');
});
