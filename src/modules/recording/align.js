// Lines up Whisper's exact words (with their times) against the script, then reads the take from
// that: which words were said, which were skipped, said differently or unclearly, where the
// speaker hesitated, and when each word was spoken.
import { VoiceFollower, similarity } from '../prompter/voice.js';
import { tokenize } from '../scripts/text.js';

const BATCH = 40; // Whisper words lined up at a time
const AHEAD = 160; // script tokens looked at past the current place
const BEHIND = 20;

/**
 * @param scriptWords tokenize(doc).words
 * @param heard [[text, start, end, confidence], …] from Whisper
 * @returns per script word: null (not heard) or { s, e, p, sim }
 */
export function alignWords(scriptWords, heard) {
  const f = new VoiceFollower(scriptWords);
  const script = f.tokens; // [{ t, word }]
  const said = [];
  for (const [text, s, e, p] of heard) for (const t of f.words(String(text))) said.push({ t, s, e, p });
  const out = new Array(scriptWords.length).fill(null);
  let at = 0;
  for (let b = 0; b < said.length; b += BATCH) {
    const batch = said.slice(b, b + BATCH);
    let pairs = local(batch, script, Math.max(0, at - BEHIND), Math.min(script.length, at + AHEAD));
    // Nothing near the reading place: the speaker skipped ahead (or went back). Look everywhere,
    // but only trust a run of several matching words.
    if (pairs.filter((x) => x.sim >= 0.8).length < 3) {
      const far = local(batch, script, 0, script.length);
      if (far.filter((x) => x.sim >= 0.8).length >= 4 && far.length > pairs.length) pairs = far;
    }
    for (const { i, j, sim } of pairs) {
      const w = script[j].word;
      const h = batch[i];
      const had = out[w];
      if (!had) out[w] = { s: h.s, e: h.e, p: h.p, sim };
      else {
        had.e = Math.max(had.e, h.e);
        had.sim = Math.min(had.sim, sim);
        had.p = Math.min(had.p, h.p);
      }
    }
    if (pairs.length) at = pairs[pairs.length - 1].j + 1;
  }
  return out;
}

/** Best local alignment of a batch of heard tokens against script[from:to]; returns matched pairs in order. */
function local(batch, script, from, to) {
  const n = batch.length;
  const m = to - from;
  if (!n || m <= 0) return [];
  const GAP_SAID = -0.6; // an extra word said that is not in the script
  const GAP_SCRIPT = -0.5; // a script word not said
  const H = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
  const B = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1)); // 1 diag, 2 up, 3 left
  let best = 0;
  let bi = 0;
  let bj = 0;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const sim = similarity(batch[i - 1].t, script[from + j - 1].t);
      const diag = H[i - 1][j - 1] + (sim > 0 ? 2 * sim : -1);
      const up = H[i - 1][j] + GAP_SAID;
      const left = H[i][j - 1] + GAP_SCRIPT;
      let v = 0;
      let k = 0;
      if (diag > v) [v, k] = [diag, 1];
      if (up > v) [v, k] = [up, 2];
      if (left > v) [v, k] = [left, 3];
      H[i][j] = v;
      B[i][j] = k;
      if (v > best) [best, bi, bj] = [v, i, j];
    }
  }
  const pairs = [];
  let i = bi;
  let j = bj;
  while (i > 0 && j > 0 && B[i][j]) {
    const k = B[i][j];
    if (k === 1) {
      const sim = similarity(batch[i - 1].t, script[from + j - 1].t);
      if (sim > 0) pairs.push({ i: i - 1, j: from + j - 1, sim });
      i--;
      j--;
    } else if (k === 2) i--;
    else j--;
  }
  return pairs.reverse();
}

const clean = (w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/**
 * Reads a take from Whisper's words. Returns the details feedback and Frame9 need:
 *   hard: Set of script word indexes to practise, with why in `why`
 *   passed: time each script word was finished (NaN before it was reached)
 *   reached: how many script words the take got through
 *   speaking(t0, t1): share of that time spent speaking
 */
export function readTake(rec) {
  const heard = rec?.whisper?.words;
  if (!rec?.scriptDoc || !heard?.length) return null;
  const tokens = tokenize(rec.scriptDoc);
  const { words, sentences } = tokens;
  const n = words.length;
  const got = alignWords(words, heard);
  const firstOfSentence = new Set(sentences.map((s) => s.start));
  const hard = new Set();
  const why = new Map();
  let reached = 0;
  got.forEach((g, i) => {
    if (g) reached = i + 1;
  });

  for (let i = 0; i < reached; i++) {
    const text = clean(words[i].text);
    if (text.length < 2) continue;
    const g = got[i];
    if (!g) {
      // One to three words missed in a row are a slip to practise; four or more in a row are a
      // part skipped on purpose, and not counted.
      let a = i;
      while (a > 0 && !got[a - 1]) a--;
      let b = i;
      while (b < n - 1 && !got[b + 1]) b++;
      if (b - a + 1 <= 3 && a > 0) {
        hard.add(i);
        why.set(i, 'skipped');
      }
      continue;
    }
    if (g.sim < 0.8) {
      hard.add(i);
      why.set(i, 'said differently');
    } else if (g.p < 0.45) {
      hard.add(i);
      why.set(i, 'unclear');
    }
    // A long stop just before a word in the middle of a sentence: the word was hard to start.
    const prev = got[i - 1];
    if (prev && !firstOfSentence.has(i) && g.s - prev.e > 1.6) {
      hard.add(i);
      why.set(i, why.get(i) || 'hesitated');
    }
  }

  // When each word was finished, filling words that were not heard from their neighbours.
  const passed = new Array(n).fill(NaN);
  let last = NaN;
  for (let i = 0; i < reached; i++) {
    if (got[i]) last = got[i].e;
    passed[i] = last;
  }
  const spans = heard.map(([, s, e]) => [s, e]);
  const speaking = (t0, t1) => {
    if (!(t1 > t0)) return NaN;
    let on = 0;
    for (const [s, e] of spans) on += Math.max(0, Math.min(e + 0.12, t1) - Math.max(s - 0.05, t0));
    return Math.min(1, on / (t1 - t0));
  };
  const firstAt = got.find(Boolean)?.s ?? 0;
  const covered = (start, end) => got.slice(start, end).filter(Boolean).length / Math.max(1, end - start);
  return { tokens, got, hard, why, passed, reached, speaking, firstAt, covered };
}
