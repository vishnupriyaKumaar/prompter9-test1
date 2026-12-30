// Feedback after a take, section by section.
// A section is a paragraph of the script (long paragraphs are split at sentence ends).
// With AI Auto Sync the app knows when each word was heard, so a word you stuck on, or
// jumped over, is a "difficult word". In Manual and Timed takes it goes by your voice:
// a long silence in the middle of a sentence marks the word you were on.
import { readTake } from './align.js';
import { tokenize } from '../scripts/text.js';

const LONG_SECTION = 60;
const SECTION_SIZE = 40;
const SILENCE = 1.3; // seconds of quiet mid-sentence that count as a stumble

export const MESSAGES = {
  good: 'Hey Wow!!! Nice, this section was so good.',
  improve: 'Hoo No!!! We need an improvement in some of the difficult words.',
  missed: 'This section wasn’t reached in this take.',
};

// A few ways of saying each, so the feedback feels like a person, not a template.
export const VARIANTS = {
  good: [
    'Hey Wow!!! Nice, this section was so good.',
    'Wow!!! You owned this part. Smooth and confident.',
    'Beautiful!!! Every word landed just right.',
    'Super!!! This section flowed like a story.',
  ],
  improve: [
    'Hoo No!!! We need an improvement in some of the difficult words.',
    'Almost there!!! A few words tripped you up:',
    'So close!!! Give these words a little practice:',
    'Nearly perfect!!! Just these words need some love:',
  ],
};
const pick = (list, seed) => list[Math.abs(seed) % list.length];
const seedOf = (text) => [...String(text)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7);
const two = (n) => String(Math.floor(n)).padStart(2, '0');
const clock = (t) => (t >= 3600 ? `${Math.floor(t / 3600)}:${two((t % 3600) / 60)}:${two(t % 60)}` : `${Math.floor(t / 60)}:${two(t % 60)}`);

/**
 * The short version for the popup after a take: a headline and at most four lines.
 * Each line says how one section went (the ones that need work first), then any disturbance.
 */
export function summary(rec) {
  const result = analyse(rec);
  if (!result) return null;
  const seed = seedOf(rec.id || rec.createdAt);
  const done = result.sections.map((s, i) => ({ ...s, n: i + 1 })).filter((s) => s.state !== 'missed');
  const order = [...done.filter((s) => s.state === 'improve'), ...done.filter((s) => s.state === 'good')];
  const lines = [];
  const noise = disturbance(rec.timeline?.noise);
  const room = noise ? 3 : 4;
  for (const s of order.slice(0, room)) {
    const text = pick(VARIANTS[s.state], seed + s.n);
    lines.push({ tone: s.state, section: s.n, text, words: s.words.slice(0, 4) });
  }
  if (order.length > room) lines[room - 1] = { tone: 'more', text: `…and ${order.length - room + 1} more sections in this take.` };
  if (noise) lines.push({ tone: 'noise', text: noise });
  return { headline: result.headline, lines, all: result };
}

/** One plain sentence about noise in the take, or null when it was quiet. */
export function disturbance(noise) {
  if (!noise) return null;
  const busy = noise.quiet > Math.max(0.03, (noise.floor || 0.01) * 2.5);
  const bursts = noise.bursts || [];
  if (bursts.length && busy) return `Background noise, and a sudden sound at ${bursts.slice(0, 2).map(clock).join(' and ')}. A quieter spot will help.`;
  if (bursts.length) return `A sudden loud sound at ${bursts.slice(0, 3).map(clock).join(', ')}. Check those moments.`;
  if (busy) return 'There was background noise in your pauses. A quieter spot will make you shine.';
  return null;
}

/** Paragraphs, with long ones split at sentence ends: [{ start, end }] in word indexes. */
export function sectionsOf(tokens) {
  const { words, sentences } = tokens;
  const out = [];
  let i = 0;
  while (i < words.length) {
    let end = i;
    while (end < words.length && words[end].para === words[i].para) end++;
    if (end - i <= LONG_SECTION) out.push({ start: i, end });
    else {
      let a = i;
      for (const s of sentences) {
        if (s.start <= a || s.start >= end) continue;
        if (s.start - a >= SECTION_SIZE) {
          out.push({ start: a, end: s.start });
          a = s.start;
        }
      }
      out.push({ start: a, end });
    }
    i = end;
  }
  return out;
}

const clean = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** Time at which reading first got past each word (or Infinity if it never did). */
export function passTimes(samples, n, field) {
  const times = new Array(n).fill(Infinity);
  let next = 0;
  let prev = null;
  for (const s of samples) {
    const p = s[field];
    if (prev && field === 1 && p > prev[1]) {
      // timed and manual positions move smoothly: share the time between the words passed
      while (next < n && p >= next + 1) {
        const k = (next + 1 - prev[1]) / (p - prev[1]);
        times[next] = prev[0] + Math.max(0, Math.min(1, k)) * (s[0] - prev[0]);
        next++;
      }
    } else {
      while (next < n && p >= next + 1) times[next++] = s[0];
    }
    prev = s;
  }
  return times;
}

/**
 * @param rec  a recording with { scriptDoc, timeline: { samples, speech } }
 * @returns null when there was no script, otherwise
 *   { sections: [{ start, end, preview, state, words }], good, total, headline, hadSound, byVoice }
 */
export function analyse(rec) {
  // After Whisper has checked the take, its exact words decide everything.
  const read = readTake(rec);
  if (read) return summarise(rec, read.tokens, read.reached, read.hard, { byVoice: true, hadSound: true, checked: 'whisper', passed: read.passed, speaking: read.speaking, why: read.why, reached: read.reached, firstAt: read.firstAt, covered: read.covered });
  if (!rec?.scriptDoc || !rec.timeline?.samples?.length) return null;
  const tokens = tokenize(rec.scriptDoc);
  const { words, sentences } = tokens;
  if (!words.length) return null;
  const samples = rec.timeline.samples;
  const speech = rec.timeline.speech || [];
  const byVoice = samples.some((s) => s[2] > 0);
  const n = words.length;
  const passed = passTimes(samples, n, byVoice ? 2 : 1);
  const reached = byVoice ? Math.max(...samples.map((s) => s[2])) : Math.max(...samples.map((s) => s[1]));
  const firstOfSentence = new Set(sentences.map((s) => s.start));
  const lastOfSentence = new Set(sentences.map((s) => s.end - 1));
  const hard = new Set();

  if (byVoice) {
    // Time spent on each word before moving past it.
    const dwell = passed.map((t, i) => (Number.isFinite(t) && Number.isFinite(passed[i - 1] ?? 0) ? t - (i ? passed[i - 1] : t) : NaN));
    const steady = dwell.filter((d) => d > 0 && Number.isFinite(d)).sort((a, b) => a - b);
    const median = steady[Math.floor(steady.length / 2)] || 0.4;
    dwell.forEach((d, i) => {
      if (d > Math.max(1.6, median * 3.5) && !firstOfSentence.has(i) && clean(words[i].text).length > 1) hard.add(i);
    });
    // Words jumped over: the voice was heard further on without them (small jumps only; big ones are skips on purpose).
    for (let k = 1; k < samples.length; k++) {
      const gap = samples[k][2] - samples[k - 1][2];
      if (gap >= 3 && gap <= 12) for (let i = samples[k - 1][2]; i < samples[k][2] - 1; i++) if (clean(words[i].text).length > 2) hard.add(i);
    }
  } else if (speech.length) {
    // A long silence in the middle of a sentence: the word on the reading line was the hard one.
    let spokeYet = false;
    for (let k = 0; k < speech.length; k++) {
      const [t, pos, on] = speech[k];
      if (on) {
        spokeYet = true;
        continue;
      }
      const resumed = speech[k + 1]?.[0];
      if (!spokeYet || resumed === undefined || resumed - t < SILENCE) continue;
      const i = Math.min(n - 1, Math.max(0, Math.floor(pos)));
      if (!lastOfSentence.has(i) && !firstOfSentence.has(i) && !/[.!?।,;:…]$/.test(words[i].text) && clean(words[i].text).length > 1) hard.add(i);
    }
  }

  return summarise(rec, tokens, reached, hard, { byVoice, hadSound: byVoice || speech.some((s) => s[2] === 1), passed });
}

/** Sections, their state and the headline, from how far the take got and the words to practise. */
function summarise(rec, tokens, reached, hard, extra) {
  const { words } = tokens;
  if (!words.length) return null;
  const sections = sectionsOf(tokens).map(({ start, end }) => {
    const preview = words.slice(start, Math.min(end, start + 8)).map((w) => w.text).join(' ') + (end - start > 8 ? '…' : '');
    // With Whisper: how many of this section's own words were heard. Otherwise: how far the take got.
    const share = extra.covered ? extra.covered(start, end) : Math.max(0, Math.min(1, (reached - start) / (end - start)));
    if (share < 0.5) return { start, end, preview, state: 'missed', words: [] };
    const list = [...new Set([...hard].filter((i) => i >= start && i < end).map((i) => clean(words[i].text)).filter(Boolean))].slice(0, 6);
    return { start, end, preview, state: list.length ? 'improve' : 'good', words: list };
  });
  const done = sections.filter((s) => s.state !== 'missed');
  const good = done.filter((s) => s.state === 'good').length;
  const headline = !done.length
    ? 'This take ended before the first section.'
    : good === done.length
      ? done.length < sections.length ? 'Hey Wow!!! Every section you read was so good.' : 'Hey Wow!!! Every section was so good.'
      : good === 0
        ? 'Hoo No!!! A few difficult words to practise.'
        : `Nice work! ${good} of ${done.length} sections were spot on.`;
  return { sections, good, total: done.length, headline, ...extra };
}
