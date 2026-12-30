// AI Auto Sync: a line never scrolls away before it has been read to the end.
import { describe, expect, it } from 'vitest';
import { PrompterRenderer } from '../src/modules/prompter/render.js';
import { DEFAULT_LOOK } from '../src/modules/prompter/look.js';
import { textToDoc, tokenize } from '../src/modules/scripts/text.js';

const SCRIPT = [1, 2, 3, 4].map(() => "I'll look up current fares for every route in the app, starting with Google Flights in Indian rupees. Google doesn't show fares through links and disallows automated reading, so I'll stop there. Airlines and Skyscanner publish current fares by route, so I'll use those.").join(" ");

function drawAt(r, look, pos, spoken, time) {
  const drawn = [];
  const ctx = {
    font: '10px x', globalAlpha: 1,
    measureText(t) { return { width: t.length * (parseFloat(this.font.split(' ')[1]) || 10) * 0.52 }; },
    fillText(text, x, y) { drawn.push({ text, y }); },
    save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, rect() {}, roundRect() {}, fill() {}, fillRect() {}, strokeText() {}, moveTo() {}, lineTo() {},
  };
  r.draw(ctx, 1280, 720, { look, pos, spoken, time, clear: 120 });
  return drawn;
}
const yOf = (drawn, word) => drawn.find((d) => d.text === word)?.y;

describe('AI Auto Sync scrolls line by line', () => {
  for (const direction of ['up', 'down']) {
    it(`the line being read stays still until its last word is said (${direction})`, () => {
      const tokens = tokenize(textToDoc(SCRIPT));
      const r = new PrompterRenderer(tokens);
      const look = { ...DEFAULT_LOOK, mode: 'voice', direction, fontSize: 36, readLine: 10 };
      drawAt(r, look, 0, 0, 0);
      const { lines } = r.layout;
      const first = lines[0];
      const next = lines[1];
      const firstWord = tokens.words[first.start].text;
      const startY = yOf(drawAt(r, look, 0, 0, 0.01), firstWord);
      // Reading through the first line word by word; the predicted position may already be in the next line.
      let t = 0.01;
      for (let w = first.start; w < next.start; w++) {
        t += 0.4;
        const y = yOf(drawAt(r, look, Math.min(next.start + 2, w + 3), w, t), firstWord);
        expect(y).toBeCloseTo(startY, 5); // not a pixel of movement
      }
      // The last word of the line is recognised: the next line takes its place within half a second.
      const nextWord = tokens.words[next.start].text;
      for (let k = 1; k <= 15; k++) drawAt(r, look, next.start, next.start, t + k / 30);
      const y = yOf(drawAt(r, look, next.start, next.start, t + 0.5), nextWord);
      expect(Math.abs(y - startY)).toBeLessThan(2);
    });
  }

  it('timed scrolling stays smooth, as before', () => {
    const tokens = tokenize(textToDoc(SCRIPT));
    const r = new PrompterRenderer(tokens);
    const look = { ...DEFAULT_LOOK, mode: 'timed', fontSize: 36 };
    const a = yOf(drawAt(r, look, 0.2, -1, 0), tokens.words[0].text);
    const b = yOf(drawAt(r, look, 1.2, -1, 0.1), tokens.words[0].text);
    expect(a).not.toBeCloseTo(b, 1);
  });
});
