// The one function that draws the prompter. The studio, the motion preview and the
// overlay export all use it, so an exported overlay matches what was on screen.
import { layoutScript, yAt } from './layout.js';
import { clamp } from '../scripts/text.js';

const REGIONS = { full: [0, 1], top: [0, 0.46], middle: [0.27, 0.73], bottom: [0.54, 1] };
/** Lines ahead of the one being read that are always in view, whatever the position or direction. */
export const LINES_AHEAD = 5;
const SPOKEN = '#6DB9FF';
const SPRING = 5; // how quickly AI Auto Sync flows to the words you said; smaller is softer
const lightCache = new Map();
function isLight(hex) {
  let v = lightCache.get(hex);
  if (v === undefined) {
    const n = parseInt(String(hex).replace('#', '').slice(0, 6), 16);
    v = 0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255) > 110;
    lightCache.set(hex, v);
  }
  return v;
}

/** @param clear pixels at the bottom to keep free for on-screen controls */
export function regionOf(look, fullHeight, clear = 0) {
  const h = fullHeight - clear;
  const [a, b] = REGIONS[look.position] || REGIONS.full;
  const top = a * h;
  const height = (b - a) * h;
  return { top, height, readY: top + height * (look.readLine / 100) };
}

/** Where the fifth line after line `i` sits; past the end of the script, where it would sit. */
function lineAhead({ lines, lineHeight }, i) {
  const last = lines.length - 1;
  const k = i + LINES_AHEAD;
  return k <= last ? lines[k].y : lines[last].y + (k - last) * lineHeight;
}

/** Keeps a layout for each size and look it has drawn, and rebuilds only when those change. */
export class PrompterRenderer {
  constructor(tokens) {
    this.tokens = tokens;
    this.key = '';
    this.layout = null;
  }

  invalidate() {
    this.key = '';
  }

  layoutFor(ctx, w, look, scale) {
    const fontPx = look.fontSize * scale;
    const box = Math.max(fontPx * 3, (w * look.textWidth) / 100);
    const key = [box, fontPx, look.fontFamily, look.bold, look.lineSpacing, look.paraSpacing].join('|');
    if (key !== this.key) {
      this.layout = layoutScript(ctx, this.tokens, look, box, fontPx);
      this.key = key;
    }
    return this.layout;
  }

  /** The most room the next five lines ever need in this script, paragraph gaps included. */
  #roomAhead(layout) {
    if (layout.roomAhead === undefined) {
      layout.roomAhead = layout.lines.reduce((most, line, i) => Math.max(most, lineAhead(layout, i) - line.y), 0) + layout.lineHeight * 1.1;
    }
    return layout.roomAhead;
  }

  /**
   * How far the script has moved, in pixels. Timed and manual scrolling follow the position
   * directly. In AI Auto Sync recognised words arrive in bursts, so the text flows towards them
   * on a soft spring: it speeds up and slows down gently, with no stops and jumps between lines.
   * It never moves past the line that is being read.
   */
  #scrollFor(layout, look, pos, spoken, time) {
    if (look.mode !== 'voice' || spoken < 0) {
      this.held = null;
      return yAt(layout, pos);
    }
    const { lines } = layout;
    let cur = 0;
    for (let i = 0; i < lines.length && lines[i].start <= spoken; i++) cur = i;
    const line = lines[cur];
    const next = cur + 1 < lines.length ? lines[cur + 1].y : layout.height;
    const read = (clamp(pos, line.start, line.end) - line.start) / Math.max(1, line.end - line.start);
    const target = line.y + (next - line.y) * read;
    const now = time ?? performance.now() / 1000;
    const h = this.held;
    if (!h || h.layout !== layout || Math.abs(target - h.y) > layout.lineHeight * 8 || now < h.t) {
      this.held = { layout, y: target, v: 0, t: now }; // first frame, a new layout or a big jump: go straight there
      return target;
    }
    const dt = Math.min(0.25, now - h.t);
    const gap = h.y - target;
    const push = (h.v + SPRING * gap) * dt;
    const ease = Math.exp(-SPRING * dt);
    h.v = (h.v - SPRING * push) * ease;
    h.y = target + (gap + push) * ease;
    h.t = now;
    return h.y;
  }

  /**
   * @param pos     reading position as a fractional word index
   * @param spoken  in voice mode, the number of words already heard (else -1)
   * @param scale   font scale: output pixels per on-screen CSS pixel
   */
  draw(ctx, w, h, { look, pos, spoken = -1, scale = 1, guide = true, visible = true, clear = 0, time }) {
    if (!visible || !this.tokens.words.length) return;
    // A short screen with very large text: the text gets just small enough for the line being
    // read and the next five to fit (with room for two paragraph breaks). Fixed for a given screen
    // and text size, so the text never changes size while you read.
    const fits = ((LINES_AHEAD + 2.3) * look.lineSpacing + 2 * look.paraSpacing) * look.fontSize * scale;
    if (fits > h - clear && h - clear > 0) scale *= (h - clear) / fits;
    const layout = this.layoutFor(ctx, w, look, scale);
    const { lines, lineHeight, fontPx, fonts, boxWidth } = layout;
    const { words, sentences } = this.tokens;
    // The line being read and the next five are always in view, measured on the real lines
    // (paragraph gaps included), in any text area and either direction. The text area (top,
    // middle, bottom or full) grows when it is too small for them at this text size.
    const area = regionOf(look, h, clear);
    const scroll = this.#scrollFor(layout, look, pos, spoken, time);
    let cur = 0;
    for (let i = 0; i < lines.length && lines[i].y <= scroll + 0.01; i++) cur = i;
    // Fixed amounts of room, the same for the whole script, so the text never stops and jumps:
    // above, for the line being read to slide away; below, for the next five lines.
    const above = lineHeight * 1.1 + fontPx * look.paraSpacing;
    const most = this.#roomAhead(layout);
    const need = above + most;
    let areaTop = area.top;
    let bottom = area.top + area.height;
    if (bottom - areaTop < need) {
      const lack = need - (bottom - areaTop);
      if (look.position === 'top') bottom += lack;
      else if (look.position === 'bottom') areaTop -= lack;
      else {
        areaTop -= lack / 2;
        bottom += lack / 2;
      }
      const shiftDown = Math.max(0, -areaTop);
      const shiftUp = Math.max(0, bottom - (h - clear));
      areaTop = Math.max(0, areaTop + shiftDown - shiftUp);
      bottom = Math.min(h - clear, bottom + shiftDown - shiftUp);
    }
    const region = { top: areaTop, height: bottom - areaTop, readY: areaTop + (bottom - areaTop) * (look.readLine / 100) };
    this.view = { line: cur, top: areaTop, bottom }; // for tests: which line is being read, and the text area
    const left = (w - boxWidth) / 2;
    const overlay = look.overlayOpacity / 100;
    const textAlpha = overlay * (look.textOpacity / 100);

    ctx.save();
    if (look.bgOpacity > 0) {
      ctx.globalAlpha = overlay * (look.bgOpacity / 100);
      ctx.fillStyle = '#000';
      ctx.fillRect(0, region.top, w, region.height);
    }
    if (look.mirror) {
      ctx.translate(w, 0);
      ctx.scale(-1, 1);
    }

    const current = clamp(Math.floor(spoken >= 0 ? Math.min(spoken, words.length - 1) : pos), 0, words.length - 1);
    const sentence = words[current].sentence;
    const sign = look.direction === 'down' ? -1 : 1;
    const fade = Math.min(lineHeight * 0.6, region.height * 0.1);
    // Scrolling up, the next lines are below the reading line; scrolling down, they are above it.
    // On a very short screen `most` may not fit: then just enough for the lines now in view.
    const part = cur + 1 < lines.length ? clamp((scroll - lines[cur].y) / (lines[cur + 1].y - lines[cur].y), 0, 1) : 0;
    const now = lineAhead(layout, cur) * (1 - part) + lineAhead(layout, cur + 1) * part - scroll + lineHeight * 1.1;
    const below = Math.min(most, Math.max(region.height - above, now));
    const readY = sign > 0
      ? Math.max(region.top + lineHeight * 1.1, Math.min(Math.max(region.readY, region.top + above), bottom - below))
      : Math.min(bottom - lineHeight * 1.1, Math.max(Math.min(region.readY, bottom - above), region.top + below));

    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, fontPx * 0.11);

    for (const line of lines) {
      const y = readY + sign * (line.y - scroll + lineHeight / 2);
      if (y < region.top - lineHeight / 2 || y > bottom + lineHeight / 2) continue;
      const edge = clamp(Math.min(y - region.top, bottom - y) / fade, 0, 1);
      if (edge <= 0) continue;
      const x0 = look.align === 'left' ? left : left + (boxWidth - line.width) / 2;
      for (let i = line.start; i < line.end; i++) {
        const word = words[i];
        const x = x0 + line.xs[i - line.start];
        const inSentence = look.highlight && word.sentence === sentence;
        const done = i < sentences[sentence].start;
        let alpha = textAlpha * edge;
        if (look.highlight && !inSentence) alpha *= done ? 0.4 : 0.78;
        ctx.font = look.bold || word.bold ? fonts.bold : fonts.normal;
        ctx.globalAlpha = alpha;
        const fill = spoken >= 0 && i < spoken && (inSentence || !look.highlight) ? SPOKEN : inSentence ? look.highlightColor : look.color;
        // A dark edge around light words, a light edge around dark ones, so either reads on any picture.
        ctx.strokeStyle = isLight(fill) ? 'rgba(0,0,0,0.6)' : 'rgba(255,255,255,0.8)';
        // AI Auto Sync: a soft bar under the word you just said, so you can see it heard you.
        if (spoken > 0 && i === spoken - 1) {
          const ww = line.ws[i - line.start];
          const pad = fontPx * 0.12;
          ctx.save();
          ctx.globalAlpha = Math.min(1, alpha + 0.2) * 0.9;
          ctx.fillStyle = look.highlightColor;
          const bar = Math.max(3, fontPx * 0.09);
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(x - pad / 2, y + fontPx * 0.52, ww + pad, bar, bar / 2) : ctx.rect(x - pad / 2, y + fontPx * 0.52, ww + pad, bar);
          ctx.fill();
          ctx.restore();
        }
        if (word.mark) {
          const ww = line.ws[i - line.start];
          const pad = fontPx * 0.06;
          const before = i > line.start && words[i - 1].mark ? 0 : pad;
          const after = i + 1 < line.end && words[i + 1].mark ? layout.space : pad;
          ctx.fillStyle = 'rgba(18,163,146,0.75)';
          ctx.fillRect(x - before, y - fontPx * 0.58, before + ww + after, fontPx * 1.16);
        } else {
          ctx.strokeText(word.text, x, y);
        }
        ctx.fillStyle = fill;
        ctx.fillText(word.text, x, y);
      }
    }

    if (guide) {
      const s = fontPx * 0.32;
      const gx = Math.max(s * 0.5, left - fontPx * 0.95);
      ctx.globalAlpha = overlay * 0.95;
      ctx.fillStyle = look.highlightColor;
      for (const [x, d] of [[gx, 1], [w - gx, -1]]) {
        ctx.beginPath();
        ctx.moveTo(x, readY - s);
        ctx.lineTo(x + d * s * 1.3, readY);
        ctx.lineTo(x, readY + s);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}