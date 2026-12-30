import { describe, expect, it } from 'vitest';
import { disturbance, summary } from '../src/modules/recording/feedback.js';
import { simplify, timelineAt } from '../src/modules/recording/recorder.js';
import { textToDoc } from '../src/modules/scripts/text.js';
import { GREETINGS } from '../src/i18n/greetings.js';
import { APP_LANGUAGES } from '../src/i18n/translate.js';

const paras = Array.from({ length: 8 }, (_, i) => `Section ${i + 1} speaks about growth and hope for every family in our state today.`).join('\n\n');
const doc = textToDoc(paras);

function steady(words, slowAt = -1) {
  const samples = [];
  let t = 0;
  for (let w = 0; w <= words; w++) {
    samples.push([+t.toFixed(2), w, w, 1]);
    t += w === slowAt ? 3.2 : 0.35;
  }
  return samples;
}

describe('feedback popup', () => {
  it('keeps to four lines, sections needing work first', () => {
    const s = summary({ id: 'a', scriptDoc: doc, timeline: { samples: steady(120, 40), speech: [] } });
    expect(s.lines.length).toBeLessThanOrEqual(4);
    expect(s.lines[0].tone).toBe('improve');
    expect(s.lines.at(-1).text).toMatch(/more sections/);
  });

  it('adds a line about the room when there was noise', () => {
    const s = summary({ id: 'b', scriptDoc: doc, timeline: { samples: steady(120), speech: [], noise: { floor: 0.01, quiet: 0.2, bursts: [] } } });
    expect(s.lines.length).toBeLessThanOrEqual(4);
    expect(s.lines.at(-1).tone).toBe('noise');
  });

  it('names the moments of sudden sounds', () => {
    expect(disturbance({ floor: 0.01, quiet: 0.01, bursts: [65, 3700] })).toMatch(/1:05, 1:01:40/);
    expect(disturbance({ floor: 0.01, quiet: 0.01, bursts: [] })).toBeNull();
  });

  it('copes with a one-hour take', () => {
    const samples = [];
    for (let i = 0; i < 36000; i++) samples.push([i / 10, Math.floor(i / 4), Math.floor(i / 4), 1]); // 10 samples a second for 60 min
    const started = performance.now();
    const small = simplify(samples);
    expect(performance.now() - started).toBeLessThan(2000);
    expect(small.length).toBeLessThan(samples.length);
    expect(timelineAt({ samples: small, looks: [] }, 3599).pos).toBeGreaterThan(8900);
  });
});

describe('greetings', () => {
  it('every app language has a greeting, a welcome and the magic line', () => {
    for (const [id] of APP_LANGUAGES) {
      const g = GREETINGS[id];
      expect(g, id).toBeTruthy();
      for (const k of ['hello', 'welcome', 'line', 'magic', 'choose']) expect(g[k], `${id}.${k}`).toBeTruthy();
    }
    expect(GREETINGS.ta.hello).toBe('வணக்கம்');
  });
});
