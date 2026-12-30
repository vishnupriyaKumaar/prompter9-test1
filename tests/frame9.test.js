import { describe, expect, it } from 'vitest';
import { band, compare, daily, frame9, overall, withTake } from '../src/modules/recording/frame9.js';
import { textToDoc } from '../src/modules/scripts/text.js';

const text = Array.from({ length: 3 }, (_, i) => `Part ${i + 1} is about courage, kindness and the courage to share our own story with everyone today.`).join('\n\n');
const doc = textToDoc(text);

/** A take read by voice at `gap` seconds a word, with voice levels and movement for each half second. */
function take(gap, { level = 0.12, body = 0.02, face = 0.02, share = 0.85, id = 'x', stumble = -1 } = {}) {
  const samples = [];
  const metrics = [];
  let t = 0;
  for (let w = 0; w <= 54; w++) {
    samples.push([+t.toFixed(2), w, w, 1]);
    t += w === stumble ? 3 : gap;
  }
  for (let m = 0; m <= t; m += 0.5) metrics.push([m, 0, level, body, face, share]);
  return { id, createdAt: Date.now(), scriptDoc: doc, timeline: { samples, speech: [], metrics, noise: { floor: 0.01, quiet: 0.01, bursts: [] } } };
}

describe('Frame9', () => {
  it('scores every section out of 9 on six parts', () => {
    const f = frame9(take(0.45));
    expect(f.sections).toHaveLength(3);
    for (const s of f.sections) {
      expect(Object.keys(s.parts).sort()).toEqual(['actions', 'communication', 'expressions', 'flow', 'speed', 'voice']);
      expect(s.score).toBeGreaterThanOrEqual(1);
      expect(s.score).toBeLessThanOrEqual(9);
    }
    expect(f.score).toBeGreaterThan(8);
  });

  it('too fast, too quiet and too still all lower the score', () => {
    const good = frame9(take(0.45, { id: 'a' })).score;
    expect(frame9(take(0.15, { id: 'b' })).parts.speed).toBeLessThan(6);
    expect(frame9(take(0.45, { id: 'c', level: 0.012 })).parts.voice).toBeLessThan(5);
    expect(frame9(take(0.45, { id: 'd', body: 0, face: 0 })).score).toBeLessThan(good);
  });

  it('a stumble costs that section a point or more, and names what to work on', () => {
    const f = frame9(take(0.45, { id: 'e', stumble: 22 }));
    const hit = f.sections.find((s) => s.start <= 22 && s.end > 22);
    expect(hit.parts.flow).toBeLessThan(9);
    expect(hit.score).toBeLessThan(f.sections[0].score);
  });

  it('works for old takes without movement data', () => {
    const r = take(0.45, { id: 'f' });
    delete r.timeline.metrics;
    const f = frame9(r);
    expect(f.parts.actions).toBeUndefined();
    expect(f.score).toBeGreaterThan(5);
  });

  it('shows the change since the last take, up or down', () => {
    const c = compare(frame9(take(0.45, { id: 'g' })), frame9(take(0.15, { id: 'h' })));
    expect(c.score).toBeGreaterThan(0);
    expect(c.sections[1]).toBeGreaterThan(0);
  });

  it('band: 9 inside the range, lower outside it', () => {
    expect(band(130, 110, 165, 50, 260)).toBe(9);
    expect(band(50, 110, 165, 50, 260)).toBe(2);
    expect(band(300, 110, 165, 50, 260)).toBe(1);
  });

  it('daily scores and the overall Frame9 (the average of the days)', () => {
    const day = (d, h) => new Date(`2026-12-${d}T${h}:00:00`).getTime();
    let log = [];
    log = withTake(log, { id: '1', createdAt: day(28, 10) }, { score: 6 });
    log = withTake(log, { id: '2', createdAt: day(28, 18) }, { score: 8 });
    log = withTake(log, { id: '3', createdAt: day(29, '09') }, { score: 8.5 });
    expect(withTake(log, { id: '3', createdAt: day(29, '09') }, { score: 8.5 })).toBeNull(); // nothing new
    expect(daily(log)).toEqual([{ day: '2026-12-28', score: 7, takes: 2 }, { day: '2026-12-29', score: 8.5, takes: 1 }]);
    expect(overall(log)).toEqual({ score: 7.8, change: 1.5, days: 2 });
  });
});
