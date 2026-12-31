// "Continue with Google", the way ChatGPT and Claude do it: the page goes to Google, the person
// picks their Google account, and Google sends them back here with a signed ID token.
//
//   GET  /api/google           → sends the browser to Google's account chooser
//   POST /api/google           → Google's answer (form post): the token is checked, the account is
//                                found or made, and the browser goes back to the app with a
//                                two-minute note that the app turns into a session (api/cloud.js)
//
// Set GOOGLE_CLIENT_ID in Vercel (a "Web application" OAuth client; it is not a secret) and add
// https://<your site>/api/google as an Authorised redirect URI. No client secret is needed.
// The token's signature (Google's public keys), audience, issuer, expiry, verified email and a
// one-time nonce are all checked, and a state cookie ties Google's answer to this browser.
import { createPublicKey, randomBytes, verify } from 'node:crypto';
import { callerOf, same, secure, tooMany } from './_lib/guard.js';
import { readFile, storeReady, updateFile, writeFile } from './_lib/store.js';
import { accountPath, cleanEmail, emailKey, googleClient, seal, unseal } from './cloud.js';

const COOKIE = 'p9_google';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const STATE_MINUTES = 10;
const NOTE_SECONDS = 120;

const site = (req) => {
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const proto = String(req.headers['x-forwarded-proto'] || (local ? 'http' : 'https')).split(',')[0];
  return `${proto}://${host}`;
};
const back = (res, where) => {
  res.statusCode = 303;
  res.setHeader('Location', where);
  res.end();
};
const cookieOf = (req) => String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || '';
const setCookie = (req, res, value, seconds) => {
  const local = site(req).startsWith('http://');
  // Google's answer is a cross-site form post, so the cookie must be SameSite=None (and Secure).
  res.setHeader('Set-Cookie', `${COOKIE}=${value}; Path=/api/google; Max-Age=${seconds}; HttpOnly; ${local ? 'SameSite=Lax' : 'SameSite=None; Secure'}`);
};

/* Google's public keys, kept as long as Google says they are good. */
let keys = { at: 0, list: [] };
async function googleKeys() {
  if (Date.now() < keys.at && keys.list.length) return keys.list;
  const answer = await fetch('https://www.googleapis.com/oauth2/v3/certs');
  if (!answer.ok) throw new Error('Could not reach Google.');
  const age = Number(/max-age=(\d+)/.exec(answer.headers.get('cache-control') || '')?.[1]) || 3600;
  keys = { at: Date.now() + Math.min(age, 86400) * 1000, list: (await answer.json()).keys || [] };
  return keys.list;
}

/** The checked contents of a Google ID token, or an error. */
export async function checkToken(token, { client, nonce, now = Date.now(), keyList }) {
  const [head, body, sig] = String(token || '').split('.');
  if (!head || !body || !sig) throw new Error('Not a Google token.');
  const header = JSON.parse(Buffer.from(head, 'base64url').toString('utf8'));
  if (header.alg !== 'RS256') throw new Error('Unexpected token type.');
  const jwk = (keyList || (await googleKeys())).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('Unknown Google key.');
  const good = verify('RSA-SHA256', Buffer.from(`${head}.${body}`), createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(sig, 'base64url'));
  if (!good) throw new Error('The token signature is wrong.');
  const claims = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  if (!ISSUERS.has(claims.iss)) throw new Error('The token is not from Google.');
  if (claims.aud !== client) throw new Error('The token is for another app.');
  if (!(Number(claims.exp) * 1000 > now - 60e3)) throw new Error('The token has run out.');
  if (!nonce || !same(claims.nonce || '', nonce)) throw new Error('The token does not belong to this sign-in.');
  if (claims.email_verified !== true && claims.email_verified !== 'true') throw new Error('This Google account has no confirmed email.');
  if (!claims.sub || !claims.email) throw new Error('The token has no account.');
  return claims;
}

/** Finds the account for this Google person, or makes one. An email account is joined to it. */
async function accountFor(claims) {
  const email = cleanEmail(claims.email);
  const key = emailKey(email);
  const name = String(claims.name || claims.given_name || '').trim().slice(0, 40) || email.split('@')[0];
  const fresh = { key, uid: `u${randomBytes(12).toString('hex')}`, email, name, v: 1, createdAt: Date.now(), google: claims.sub };
  try {
    await writeFile(accountPath(key), fresh, { create: true });
    return { ...fresh, isNew: true };
  } catch (error) {
    if (!error.clash) throw error;
  }
  let other = false;
  const acc = await updateFile(accountPath(key), (now) => {
    if (!now) return now;
    if (now.google && now.google !== claims.sub) {
      other = true;
      return now;
    }
    return now.google ? now : { ...now, google: claims.sub };
  });
  if (!acc) return (await readFile(accountPath(key)))?.data;
  if (other) throw new Error('This email is joined to a different Google account.');
  return acc;
}

async function formOf(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let text = typeof req.body === 'string' ? req.body : '';
  if (!text) {
    let size = 0;
    const parts = [];
    for await (const part of req) {
      size += part.length;
      if (size > 16 * 1024) throw new Error('Too large');
      parts.push(part);
    }
    text = Buffer.concat(parts).toString('utf8');
  }
  return Object.fromEntries(new URLSearchParams(text));
}

export default async function handler(req, res) {
  secure(res);
  const client = googleClient();
  const fail = (message) => back(res, `/#/?google_error=${encodeURIComponent(message)}`);
  if (!client || !storeReady()) return fail('Continue with Google is not set up on this site yet.');
  try {
    if (req.method === 'GET') {
      if (tooMany(req, 'google:start', { limit: 30, perSeconds: 300 })) return fail('Too many tries. Wait 5 minutes and try again.');
      const state = randomBytes(18).toString('base64url');
      const nonce = randomBytes(18).toString('base64url');
      setCookie(req, res, await seal({ s: state, n: nonce, x: Date.now() + STATE_MINUTES * 60e3 }), STATE_MINUTES * 60);
      const to = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      to.search = new URLSearchParams({
        client_id: client,
        redirect_uri: `${site(req)}/api/google`,
        response_type: 'id_token',
        response_mode: 'form_post',
        scope: 'openid email profile',
        prompt: 'select_account',
        state,
        nonce,
      }).toString();
      return back(res, to.toString());
    }
    if (req.method !== 'POST') return fail('Not allowed.');
    if (tooMany(req, 'google:answer', { limit: 30, perSeconds: 300 })) return fail('Too many tries. Wait 5 minutes and try again.');
    const form = await formOf(req);
    const saved = await unseal(cookieOf(req));
    setCookie(req, res, '', 0); // used once
    if (form.error) return fail(form.error === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google could not sign you in. Try again.');
    if (!saved?.s || !same(form.state || '', saved.s)) return fail('This Google sign-in ran out. Press Continue with Google again.');
    const claims = await checkToken(form.id_token, { client, nonce: saved.n });
    const acc = await accountFor(claims);
    const note = await seal({ g: 1, n: acc.isNew ? 1 : 0, e: acc.key, v: acc.v, x: Date.now() + NOTE_SECONDS * 1000 });
    return back(res, `/#/?google=${encodeURIComponent(note)}`);
  } catch (error) {
    console.warn('[google]', callerOf(req), error.message);
    return fail(/^[A-Z][^<>]{0,120}\.$/.test(error.message) ? error.message : 'Google could not sign you in. Try again.');
  }
}