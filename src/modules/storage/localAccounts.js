// Accounts that work at once, with nothing to set up: kept in this browser on this device.
// Passwords and phone numbers are never stored as typed: each is turned into a salted
// PBKDF2-SHA256 hash, so reading the stored data does not reveal them.
// When Firebase is set up (VITE_FIREBASE_ settings), the login page uses Firebase instead,
// and accounts then work across devices.
import { useSyncExternalStore } from 'react';
import { endTour, startTour } from './tour.js';

const KEY = 'prompter9-accounts';
const ROUNDS = 150000;
const RESET_MINUTES = 10;
const listeners = new Set();
const resets = new Map(); // short-lived reset notes, in memory only

function load() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || '{}');
    return { users: data.users || {}, session: data.session || null };
  } catch {
    return { users: {}, session: null };
  }
}
let data = load();
function save(next) {
  data = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    throw new Error('This browser is not letting Prompter9 save. Turn off private browsing and try again.');
  }
  snapshot = toUser();
  listeners.forEach((f) => f());
}

const toUser = () => {
  const u = data.session && data.users[data.session];
  return u ? { uid: `local:${u.email}`, email: u.email, displayName: u.username, local: true } : null;
};
let snapshot = toUser();

/** The signed-in local account, or null. Re-renders when it changes. */
export function useLocalAccount() {
  return useSyncExternalStore((f) => (listeners.add(f), () => listeners.delete(f)), () => snapshot);
}
export const localAccount = () => snapshot;

const cleanEmail = (email) => String(email || '').trim().toLowerCase();
const digits = (phone) => String(phone || '').replace(/\D/g, '').slice(-10);
const bytes = (n) => crypto.getRandomValues(new Uint8Array(n));
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (h) => new Uint8Array(h.match(/../g).map((x) => parseInt(x, 16)));

async function hash(secret, saltHex) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations: ROUNDS }, key, 256);
  return hex(bits);
}
const sameText = (a, b) => {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

export async function createLocal(username, email, password, phone) {
  const mail = cleanEmail(email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw new Error('Enter a full email address.');
  if (data.users[mail]) throw new Error('There is already an account for this email. Sign in instead.');
  const salt = hex(bytes(16));
  const phoneSalt = hex(bytes(16));
  const user = {
    username: username.trim(),
    email: mail,
    salt,
    hash: await hash(password, salt),
    phoneSalt,
    phoneHash: await hash(digits(phone), phoneSalt),
    created: Date.now(),
  };
  startTour(`local:${mail}`); // only a brand-new account gets the first-time tips
  save({ users: { ...data.users, [mail]: user }, session: mail });
  return toUser();
}

export async function signInLocal(email, password) {
  const user = data.users[cleanEmail(email)];
  // Hash even when there is no such account, so the answer takes as long either way.
  const check = await hash(password, user?.salt || '00'.repeat(16));
  if (!user || !sameText(check, user.hash)) throw new Error('That email and password do not match. Check them, or reset the password.');
  save({ ...data, session: user.email });
  return toUser();
}

/** "Forgot password", step 1: the email and phone number must belong to the same account. */
export async function checkLocal(email, phone) {
  const user = data.users[cleanEmail(email)];
  const check = await hash(digits(phone), user?.phoneSalt || '00'.repeat(16));
  if (!user || !sameText(check, user.phoneHash)) throw new Error('That email and phone number do not match an account.');
  const note = hex(bytes(16));
  resets.set(note, { email: user.email, until: Date.now() + RESET_MINUTES * 60e3 });
  return { note, name: user.username };
}

/** Step 2: the new password, with the note from step 1. A note works once. */
export async function resetLocal(note, password) {
  const r = resets.get(note);
  resets.delete(note);
  if (!r || r.until < Date.now()) throw new Error('This reset has run out. Check your email and phone number again.');
  const user = data.users[r.email];
  const salt = hex(bytes(16));
  save({ users: { ...data.users, [r.email]: { ...user, salt, hash: await hash(password, salt) } }, session: data.session === r.email ? null : data.session });
  return { ok: true, email: r.email };
}

export function signOutLocal() {
  endTour();
  save({ ...data, session: null });
}