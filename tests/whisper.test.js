import { describe, expect, it } from 'vitest';
import { readTake } from '../src/modules/recording/align.js';
import { analyse } from '../src/modules/recording/feedback.js';
import { frame9 } from '../src/modules/recording/frame9.js';
import { textToDoc } from '../src/modules/scripts/text.js';

const P1 = 'Good morning everyone and welcome to the launch of our programme for young creators.';
const P2 = 'Today we celebrate extraordinary entrepreneurship and the courage it takes to begin.';
const P3 = 'Every one of you has a story worth telling, and this stage is yours.';
const SCRIPT = [P1, P2, P3].join('\n\n');

/** Whisper's words, said at a steady pace: [text, start, end, confidence] */
function said(text, { from = 0, gap = 0.42, p = 0.95, pauses = {} } = {}) {
  let t = from;
  return text.split(' ').map((w, i) => {
    t += pauses[i] || 0;
    const out = [w, +t.toFixed(2), +(t + gap * 0.8).toFixed(2), p];
    t += gap;
    return out;
  });
}
const take = (words, script = SCRIPT) => ({ id: Math.random().toString(36), scriptDoc: textToDoc(script), timeline: { samples: [[0, 0, 0, 1]], speech: [] }, whisper: { words, at: Date.now() } });
const hardWords = (r) => [...r.hard].map((i) => r.tokens.words[i].text.replace(/[^\p{L}\p{M}]/gu, ''));

describe('Whisper: exact words after a take', () => {
  it('a perfect read has nothing to practise and every section is good', () => {
    const r = readTake(take(said(SCRIPT.replace(/\n+/g, ' '))));
    expect(r.reached).toBe(r.tokens.words.length);
    expect(r.hard.size).toBe(0);
    const a = analyse(take(said(SCRIPT.replace(/\n+/g, ' '))));
    expect(a.checked).toBe('whisper');
    expect(a.sections.every((s) => s.state === 'good')).toBe(true);
  });

  it('a skipped word, a word said differently and an unclear word are found', () => {
    const words = said(SCRIPT.replace(/\n+/g, ' '));
    const skip = words.findIndex((w) => w[0] === 'programme');
    const wrong = words.findIndex((w) => w[0] === 'extraordinary');
    const unclear = words.findIndex((w) => w[0] === 'courage');
    words[wrong] = ['ordinary', ...words[wrong].slice(1)]; // said as a different word
    words[unclear][3] = 0.2;
    words.splice(skip, 1);
    const r = readTake(take(words));
    expect(hardWords(r)).toEqual(expect.arrayContaining(['programme', 'extraordinary', 'courage']));
    expect(r.why.get(r.tokens.words.findIndex((w) => w.text.startsWith('programme')))).toBe('skipped');
    expect(hardWords(r)).toHaveLength(3);
  });

  it('a long stop in the middle of a sentence marks the word that was hard to start', () => {
    const text = SCRIPT.replace(/\n+/g, ' ');
    const at = text.split(' ').indexOf('entrepreneurship');
    const r = readTake(take(said(text, { pauses: { [at]: 2.4 } })));
    expect(hardWords(r)).toEqual(['entrepreneurship']);
  });

  it('a paragraph skipped on purpose is not counted as difficult words', () => {
    const r = readTake(take([...said(P1), ...said(P3, { from: 8 })]));
    expect(r.hard.size).toBe(0);
    const a = analyse(take([...said(P1), ...said(P3, { from: 8 })]));
    expect(a.sections.map((s) => s.state)).toEqual(['good', 'missed', 'good']);
  });

  it('a take that stopped part way: the rest is not marked', () => {
    const a = analyse(take(said(P1)));
    expect(a.sections.map((s) => s.state)).toEqual(['good', 'missed', 'missed']);
  });

  it('Tamil: changed endings still match, a skipped word is found', () => {
    const script = 'அனைவருக்கும் காலை வணக்கம். இன்று நாம் ஒரு புதிய திட்டத்தை தொடங்குகிறோம். இந்த திட்டம் இளைஞர்களுக்கானது.';
    const ok = readTake(take(said('அனைவருக்கும் காலை வணக்கம் இன்று நாம் ஒரு புதிய திட்டத்த தொடங்குகிறோம் இந்த திட்டம் இளைஞர்களுக்கானது'), script));
    expect(ok.hard.size).toBe(0);
    const miss = readTake(take(said('அனைவருக்கும் காலை வணக்கம் இன்று நாம் ஒரு திட்டத்தை தொடங்குகிறோம் இந்த திட்டம் இளைஞர்களுக்கானது'), script));
    expect(hardWords(miss)).toEqual(['புதிய']);
  });

  it('Frame9 uses the exact timings', () => {
    const f = frame9(take(said(SCRIPT.replace(/\n+/g, ' '))));
    expect(f.sections).toHaveLength(3);
    expect(f.parts.speed).toBe(9); // 0.42 s a word is about 143 words a minute
    expect(f.parts.flow).toBe(9);
  });

  it('an hour-long take is lined up quickly', () => {
    const paras = Array.from({ length: 420 }, (_, i) => `Part ${i + 1}: ${[P1, P2, P3][i % 3]}`);
    const text = paras.join(' ');
    const words = said(text);
    expect(words.length).toBeGreaterThan(6000); // about 45 minutes at this pace
    const started = performance.now();
    const r = readTake(take(words, paras.join('\n\n')));
    expect(performance.now() - started).toBeLessThan(8000);
    expect(r.reached).toBe(r.tokens.words.length);
    expect(r.hard.size).toBe(0);
  }, 20000);
});
