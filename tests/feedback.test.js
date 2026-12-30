import { describe, expect, it } from 'vitest';
import { analyse, sectionsOf, MESSAGES } from '../src/modules/recording/feedback.js';
import { chooseColours, mainColours, standOut } from '../src/modules/camera/autoColor.js';
import { textToDoc, tokenize } from '../src/modules/scripts/text.js';

const doc = textToDoc('Good morning everyone. Welcome to the launch of our new programme.\n\nToday we celebrate extraordinary entrepreneurship across Tamil Nadu. Thank you all.');

describe('feedback after a take', () => {
  it('splits the script into paragraph sections', () => {
    const s = sectionsOf(tokenize(doc));
    expect(s.length).toBe(2);
    expect(s[0]).toEqual({ start: 0, end: 11 });
  });

  it('AI Auto Sync: a smooth section is good, a word you stuck on is a difficult word', () => {
    // 0.35 s a word, except "entrepreneurship" (word 15), which took 3 seconds
    const samples = [];
    let t = 0;
    for (let w = 0; w <= 20; w++) {
      samples.push([+t.toFixed(2), w, w, 1]);
      t += w === 15 ? 3 : 0.35;
    }
    const out = analyse({ scriptDoc: doc, timeline: { samples, speech: [] } });
    expect(out.sections[0].state).toBe('good');
    expect(out.sections[1].state).toBe('improve');
    expect(out.sections[1].words).toContain('entrepreneurship');
    expect(MESSAGES.good).toMatch(/Hey Wow/);
    expect(MESSAGES.improve).toMatch(/Hoo No/);
    expect(out.headline).toMatch(/1 of 2/);
  });

  it('Timed: a long silence mid-sentence marks the word on the reading line', () => {
    const samples = [[0, 0, -1, 1], [10, 20, -1, 1]]; // two words a second
    const speech = [[0.2, 0.4, 1], [7.4, 14.8, 0], [9.2, 18.4, 1]]; // quiet for 1.8 s on word 14 ("extraordinary")
    const out = analyse({ scriptDoc: doc, timeline: { samples, speech } });
    expect(out.sections[0].state).toBe('good');
    expect(out.sections[1].words).toEqual(['extraordinary']);
  });

  it('a section the take never reached is marked as not reached', () => {
    const out = analyse({ scriptDoc: doc, timeline: { samples: [[0, 0, -1, 1], [5, 9, -1, 1]], speech: [[0, 0, 1]] } });
    expect(out.sections[1].state).toBe('missed');
    expect(out.total).toBe(1);
  });

  it('no script, no feedback', () => {
    expect(analyse({ scriptDoc: null, timeline: { samples: [] } })).toBe(null);
  });
});

describe('text colour against your clothes', () => {
  const block = (rgb, n = 400) => {
    const d = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) d.set([...rgb, 255], i * 4);
    return d;
  };
  it('finds the main colour of a block of pixels', () => {
    const [c] = mainColours(block([250, 210, 40]));
    expect(c.share).toBe(1);
    expect(Math.round(c.rgb[0])).toBe(250);
  });
  it('yellow words on a yellow shirt change to another colour; on a dark shirt they stay', () => {
    const yellowShirt = mainColours(block([255, 210, 45]));
    const out = chooseColours(yellowShirt, '#FFD32A', '#FFD32A');
    expect(out.color).not.toBe('#FFD32A');
    expect(standOut(out.color, yellowShirt)).toBeGreaterThan(40);
    expect(out.highlight).not.toBe(out.color);
    const navy = mainColours(block([20, 30, 70]));
    expect(chooseColours(navy, '#FFD32A', '#7CC0FF').color).toBe('#FFD32A');
  });
  it('white words on a white shirt change too', () => {
    const white = mainColours(block([245, 245, 245]));
    expect(chooseColours(white, '#FFFFFF', '#FFD32A').color).not.toBe('#FFFFFF');
  });
});
