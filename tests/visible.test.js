// While a line is being read, it and the next five lines are always on screen and clearly
// visible: in every text area (top, middle, bottom, whole screen, the black band), in both
// scroll directions, on a phone and a laptop, at small and large text.
import { describe, expect, it } from 'vitest';
import { PrompterRenderer, LINES_AHEAD } from '../src/modules/prompter/render.js';
import { DEFAULT_LOOK, bandLook, topBandHeight } from '../src/modules/prompter/look.js';
import { textToDoc, tokenize } from '../src/modules/scripts/text.js';

const SCRIPT = Array.from({ length: 12 }, (_, i) => `Paragraph ${i + 1}. Home has just two big buttons, Script and Record. My videos, Settings and Log out are in the menu. Easy layout, light colours, and every line easy to read.`).join('\n\n');

/** A canvas that records what was drawn, where, and how strongly. */
function fakeCanvas() {
  const drawn = [];
  const ctx = {
    font: '10px x', globalAlpha: 1,
    measureText(t) {
      return { width: t.length * (parseFloat(this.font.split(' ')[1]) || 10) * 0.52 };
    },
    fillText(text, x, y) {
      drawn.push({ text, y, alpha: this.globalAlpha });
    },
    save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, rect() {}, roundRect() {}, fill() {}, fillRect() {}, strokeText() {}, moveTo() {}, lineTo() {},
  };
  return { ctx, drawn };
}

function check({ w, h, look, clear = 0 }) {
  const tokens = tokenize(textToDoc(SCRIPT));
  const r = new PrompterRenderer(tokens);
  // read from part-way into the script, at several places inside a line
  for (const pos of [40, 57.5, 90.2, 131]) {
    const { ctx, drawn } = fakeCanvas();
    r.draw(ctx, w, h, { look, pos, spoken: Math.floor(pos), scale: 1, clear });
    const { lines, lineHeight } = r.layout;
    const at = r.view.line; // the line at the reading position
    expect(lines[at].start).toBeLessThanOrEqual(Math.ceil(pos));
    for (let k = 0; k <= LINES_AHEAD && at + k < lines.length; k++) {
      const line = lines[at + k];
      const first = tokens.words[line.start].text;
      const hit = drawn.find((d) => d.text === first && Math.abs(d.alpha) > 0);
      expect(hit, `line +${k} (“${first}…”) drawn at all`).toBeTruthy();
      // fully inside the screen area that is not covered by the buttons
      const ys = drawn.filter((d) => d.text === first).map((d) => d.y);
      expect(ys.some((v) => v - lineHeight / 2 >= -0.5 && v + lineHeight / 2 <= h - clear + 0.5), `line +${k} fully on screen (y=${ys.join(',')}, h=${h})`).toBe(true);
      // clearly visible, not faded out
      expect(Math.max(...drawn.filter((d) => d.text === first).map((d) => d.alpha)), `line +${k} clearly visible`).toBeGreaterThan(0.75);
    }
  }
}

const SCREENS = [
  ['phone', 390, 844, 150],
  ['laptop', 1280, 720, 150],
];

describe('the reading line and the next five lines are always visible', () => {
  for (const [name, w, h, clear] of SCREENS) {
    for (const position of ['top', 'middle', 'bottom', 'full']) {
      for (const direction of ['up', 'down']) {
        for (const fontSize of [28, 42, 64]) {
          it(`${name}, ${position}, scrolling ${direction}, ${fontSize}px`, () => {
            check({ w, h, clear, look: { ...DEFAULT_LOOK, position, direction, fontSize, readLine: direction === 'down' ? 8 : 34 } });
          });
        }
      }
    }
    for (const direction of ['up', 'down']) {
      for (const topLines of [4, 6, 9]) {
        it(`${name}, black band at the top, ${topLines} lines asked for, scrolling ${direction}`, () => {
          const base = { ...DEFAULT_LOOK, layout: 'top', topLines, direction, fontSize: 36 };
          const band = topBandHeight(base, h);
          check({ w, h: band, look: bandLook(base, band) });
        });
      }
    }
  }
});
