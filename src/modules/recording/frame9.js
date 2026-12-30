// Frame9: a score out of 9 for each section of a take, and for the whole take.
//
// Each section is scored on six parts, each out of 9:
//   Voice          clear and steady: how far your voice stands above the room's quiet level
//   Speed          a natural pace, about 110 to 165 words a minute
//   Flow           few difficult words (words you stuck on or skipped)
//   Actions        body movement in the camera picture: not frozen, not restless
//   Expressions    movement around the face: a lively face, not a still one
//   Communication  how much of the section you spent speaking, rather than in long silences
// A part is left out when a take has no data for it (an old take, or no camera or microphone),
// and the section's score is the average of the parts it has.
import { analyse, passTimes } from './feedback.js';

export const PARTS = ['voice', 'speed', 'flow', 'actions', 'expressions', 'communication'];
export const PART_NAMES = { voice: 'Voice', speed: 'Speed', flow: 'Flow', actions: 'Actions', expressions: 'Expressions', communication: 'Communication' };

const one = (x) => Math.round(x * 10) / 10;
const clamp9 = (x) => Math.max(1, Math.min(9, x));
/** 9 between lo and hi, falling to 2 at zeroLo and zeroHi (and to 1 beyond). */
export function band(x, lo, hi, zeroLo, zeroHi) {
  if (x < lo) return clamp9(2 + (7 * (x - zeroLo)) / (lo - zeroLo));
  if (x > hi) return clamp9(9 - (7 * (x - hi)) / (zeroHi - hi));
  return 9;
}
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const quantile = (xs, q) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
};

const cache = new Map();

/**
 * @param rec a recording with scriptDoc and timeline
 * @returns null when there is nothing to score, otherwise
 *   { score, parts: {…}, sections: [{ n, start, end, score, parts: {…}, weakest }] }
 */
export function frame9(rec) {
  if (!rec) return null;
  const key = `${rec.id}:${rec.updatedAt || rec.createdAt || ''}:${rec.timeline?.samples?.length || 0}:${rec.whisper?.at || 0}`;
  if (rec.id && cache.has(key)) return cache.get(key);
  const out = score(rec);
  if (rec.id) {
    if (cache.size > 200) cache.clear();
    cache.set(key, out);
  }
  return out;
}

function score(rec) {
  const a = analyse(rec);
  if (!a || !a.total) return null;
  const tl = rec.timeline || {};
  const samples = tl.samples?.length ? tl.samples : [[0, 0, 0, 1]];
  const n = a.sections.at(-1).end;
  const lastT = Math.max(samples.at(-1)[0], rec.whisper?.words?.at(-1)?.[2] || 0);
  const field = a.byVoice ? 2 : 1;
  // Checked by Whisper: exact times for every word.
  const passed = a.passed || passTimes(samples, n, field);
  const reached = a.checked === 'whisper' ? a.reached : Math.ceil(samples.reduce((m, x) => Math.max(m, x[field]), 0));
  const metrics = tl.metrics || [];
  const speech = tl.speech || [];
  const floor = Math.max(0.004, tl.noise?.floor || 0.01);
  // The camera's own noise: the quietest moments of the take, so a grainy picture is not "movement".
  const bodyAll = metrics.map((m) => m[3]).filter((x) => x >= 0);
  const faceAll = metrics.map((m) => m[4]).filter((x) => x >= 0);
  // Capped, so someone who keeps moving steadily is not mistaken for a noisy camera.
  const bodyNoise = Math.min(0.006, quantile(bodyAll, 0.1) * 0.8);
  const faceNoise = Math.min(0.006, quantile(faceAll, 0.1) * 0.8);

  const sections = [];
  a.sections.forEach((s, i) => {
    if (s.state === 'missed') return;
    const t0 = s.start ? (Number.isFinite(passed[s.start - 1]) ? passed[s.start - 1] : firstSpeech(speech, a)) : firstSpeech(speech, a);
    const t1 = Number.isFinite(passed[s.end - 1]) ? passed[s.end - 1] : lastT;
    const dur = Math.max(1, t1 - t0);
    const inside = metrics.filter((m) => m[0] >= t0 && m[0] <= t1 + 0.5);
    const parts = {};

    // Speed: words in the section over the time it took.
    const read = Math.min(s.end, reached) - s.start;
    const wpm = (Math.max(1, read) / dur) * 60;
    parts.speed = band(wpm, 110, 165, 50, 260);

    // Flow: each difficult word costs a point and a half.
    parts.flow = clamp9(9 - s.words.length * 1.5);

    // Voice: how clearly the voice stands above the room, and that it stays steady.
    const levels = inside.map((m) => m[2]).filter((x) => x > 0);
    if (levels.length >= 2) {
      const snr = mean(levels) / floor;
      let v = band(Math.log2(snr), 2.3, 6.2, 0.3, 9);
      const m = mean(levels);
      const cv = Math.sqrt(mean(levels.map((x) => (x - m) ** 2))) / (m || 1);
      if (cv > 0.9) v -= 1; // very uneven: some words lost, some shouted
      parts.voice = clamp9(v);
    }

    // Communication: the share of the section spent speaking.
    const shares = inside.map((m) => m[5]).filter((x) => x >= 0);
    const share = a.speaking ? a.speaking(t0, t1) : shares.length ? mean(shares) : speakingShare(speech, t0, t1);
    if (Number.isFinite(share)) parts.communication = band(share, 0.55, 0.95, 0.1, 1.2);

    // Actions and expressions: movement in the picture, above the camera's own noise.
    const body = inside.map((m) => m[3]).filter((x) => x >= 0);
    const face = inside.map((m) => m[4]).filter((x) => x >= 0);
    if (body.length >= 2) parts.actions = band(Math.max(0, mean(body) - bodyNoise), 0.008, 0.05, 0, 0.14);
    if (face.length >= 2) parts.expressions = band(Math.max(0, mean(face) - faceNoise), 0.008, 0.06, 0, 0.16);

    const have = PARTS.filter((p) => parts[p] !== undefined);
    for (const p of have) parts[p] = one(parts[p]);
    const weakest = have.reduce((w, p) => (w === null || parts[p] < parts[w] ? p : w), null);
    sections.push({ n: i + 1, start: s.start, end: s.end, score: one(mean(have.map((p) => parts[p]))), parts, weakest: parts[weakest] < 7 ? weakest : null });
  });
  if (!sections.length) return null;
  const parts = {};
  for (const p of PARTS) {
    const xs = sections.map((s) => s.parts[p]).filter((x) => x !== undefined);
    if (xs.length) parts[p] = one(mean(xs));
  }
  return { score: one(mean(sections.map((s) => s.score))), parts, sections };
}

const firstSpeech = (speech, a) => a?.firstAt ?? speech.find((s) => s[2] === 1)?.[0] ?? 0;
function speakingShare(speech, t0, t1) {
  if (!speech.length) return NaN;
  let on = null;
  let total = 0;
  for (const [t, , start] of speech) {
    if (start && on === null) on = t;
    if (!start && on !== null) {
      total += Math.max(0, Math.min(t, t1) - Math.max(on, t0));
      on = null;
    }
  }
  if (on !== null) total += Math.max(0, t1 - Math.max(on, t0));
  return total / Math.max(1, t1 - t0);
}

/** Change from an earlier take: overall and per section number. */
export function compare(now, before) {
  if (!now || !before) return null;
  const sections = {};
  for (const s of now.sections) {
    const b = before.sections.find((x) => x.n === s.n);
    if (b) sections[s.n] = one(s.score - b.score);
  }
  return { score: one(now.score - before.score), sections };
}

/* Daily history. Each take's score is kept in the account's settings, so it follows the
   person to every device and stays even after the video is deleted. */

export const dayOf = (ms) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** log: [[takeId, time, score], …] → [{ day, score, takes }] sorted by day */
export function daily(log = []) {
  const days = new Map();
  for (const [, at, s] of log) {
    const d = dayOf(at);
    const e = days.get(d) || { day: d, sum: 0, takes: 0 };
    e.sum += s;
    e.takes++;
    days.set(d, e);
  }
  return [...days.values()].sort((x, y) => (x.day < y.day ? -1 : 1)).map((e) => ({ day: e.day, score: one(e.sum / e.takes), takes: e.takes }));
}

/** The Frame9 on the Home page: the average of the daily scores. */
export function overall(log = []) {
  const days = daily(log);
  if (!days.length) return null;
  const score = one(mean(days.map((d) => d.score)));
  const change = days.length > 1 ? one(days.at(-1).score - days.at(-2).score) : null;
  return { score, change, days: days.length };
}

/** Adds (or updates) a take in the log; returns the new log, or null if nothing changed. */
export function withTake(log = [], rec, result) {
  if (!result) return null;
  const i = log.findIndex((e) => e[0] === rec.id);
  const entry = [rec.id, rec.createdAt || Date.now(), result.score];
  if (i >= 0 && log[i][2] === result.score) return null;
  const next = i >= 0 ? log.map((e, k) => (k === i ? entry : e)) : [...log, entry];
  return next.slice(-3000);
}
