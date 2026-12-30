// Runs on Vercel. Gives this app's own pages a pass for the Whisper speech service that lasts ten
// minutes, signed with WHISPER_SHARED_SECRET, so the secret itself never reaches a phone or browser.
// The speech service (speech-service/ in this project) runs on its own server: see docs/WHISPER.md.
import { randomBytes } from 'node:crypto';
import { hmac, sameSite, secure, tooMany } from './_lib/guard.js';

const LIFETIME = 10 * 60; // seconds

export function makePass(secret, now = Date.now()) {
  const body = Buffer.from(JSON.stringify({ exp: Math.floor(now / 1000) + LIFETIME, n: randomBytes(8).toString('hex') })).toString('base64url');
  return `${body}.${hmac(secret, body)}`;
}

export default function handler(req, res) {
  secure(res);
  const url = (process.env.WHISPER_SERVICE_URL || '').trim().replace(/\/+$/, '');
  const secret = process.env.WHISPER_SHARED_SECRET || '';
  const ready = Boolean(url && secret.length >= 32);
  if (req.method === 'GET') return res.status(200).json({ ready });
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use GET or POST.' });
  if (!ready) return res.status(503).json({ error: 'Whisper is not set up: add WHISPER_SERVICE_URL and WHISPER_SHARED_SECRET in Vercel.' });
  if (!sameSite(req)) return res.status(403).json({ error: 'Not allowed.' });
  if (tooMany(req, 'whisper:pass', { limit: 30, perSeconds: 60 })) return res.status(429).json({ error: 'Too many requests. Wait a minute.' });
  return res.status(200).json({ url, token: makePass(secret) });
}
