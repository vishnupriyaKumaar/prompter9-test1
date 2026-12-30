// Protection shared by every server route: one place for limits, checks and safe replies.
import { createHmac, timingSafeEqual } from 'node:crypto';

const MAX_BODY = 4 * 1024; // no request needs more than a few hundred bytes

/** Who is asking, as far as the network can tell. Vercel puts the caller's address first. */
export function callerOf(req) {
  const forwarded = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return forwarded || req.headers['x-real-ip'] || req.socket?.remoteAddress || 'unknown';
}

// A sliding-window limit per caller and route. Each server copy keeps its own count, so this
// stops a single noisy caller; Vercel's firewall (see README) stops floods across all copies.
const windows = new Map();
export function tooMany(req, route, { limit, perSeconds }) {
  const now = Date.now();
  const key = `${route}|${callerOf(req)}`;
  const since = now - perSeconds * 1000;
  const hits = (windows.get(key) || []).filter((t) => t > since);
  hits.push(now);
  windows.set(key, hits);
  if (windows.size > 20000) {
    // Forget the oldest callers so memory stays bounded however many arrive.
    for (const k of [...windows.keys()].slice(0, 5000)) windows.delete(k);
  }
  return hits.length > limit;
}

/** Headers every reply carries. */
export function secure(res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
}

/** Only this app's own pages may call the server. */
export function sameSite(req) {
  let from = '';
  try {
    from = new URL(req.headers.origin).host;
  } catch {
    return false;
  }
  return from === req.headers.host;
}

/** The request body as an object, refusing anything large or malformed. */
export async function readJson(req, max = MAX_BODY) {
  if (req.body && typeof req.body === 'object') {
    if (JSON.stringify(req.body).length > max) throw Object.assign(new Error('Too large'), { status: 413 });
    return req.body;
  }
  if (typeof req.body === 'string') return parse(req.body, max);
  let size = 0;
  const parts = [];
  for await (const part of req) {
    size += part.length;
    if (size > max) throw Object.assign(new Error('Too large'), { status: 413 });
    parts.push(part);
  }
  return parse(Buffer.concat(parts).toString('utf8'), max);
}

function parse(text, max = MAX_BODY) {
  if (text.length > max) throw Object.assign(new Error('Too large'), { status: 413 });
  try {
    const out = JSON.parse(text || '{}');
    if (!out || typeof out !== 'object' || Array.isArray(out)) throw new Error();
    return out;
  } catch {
    throw Object.assign(new Error('Bad request'), { status: 400 });
  }
}

/** Compares two secrets in constant time, so timing reveals nothing. */
export function same(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

export const hmac = (secret, text) => createHmac('sha256', secret).update(text).digest('hex');

/** A fetch that gives up after `ms`, so a slow outside service cannot tie up the server. */
export async function fetchWithin(url, options = {}, ms = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}
