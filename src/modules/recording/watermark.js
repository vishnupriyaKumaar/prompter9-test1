// The Prompter9 watermark: a small logo with the name beside it, light and see-through, placed
// a little beside the speaker's shoulder (lower middle-left of a centred speaker).
import DOTS from '../../components/logoDots.json';
import { DEFAULT_BG, makeTheme } from '../theme.js';

const brand = makeTheme(DEFAULT_BG);

/** Where the mark sits and how big it is, as parts of the frame. Shared with the live preview. */
export function watermarkSpot(width, height) {
  const short = Math.min(width, height);
  const logo = Math.round(short * 0.034); // about 24 px on a 720p video
  const type = Math.max(9, Math.round(short * 0.017));
  const portrait = height > width;
  return {
    logo,
    type,
    gap: Math.round(logo * 0.3),
    left: Math.round(width * (portrait ? 0.2 : 0.335)),
    middle: Math.round(height * (portrait ? 0.74 : 0.7)),
  };
}

export const WATERMARK = { logoAlpha: 0.85, textAlpha: 0.72, text: '#ececec' };

/** Draws the mark once for a frame size, then returns paint(ctx, w, h), which stamps it. */
export async function watermarkPainter(width, height) {
  await document.fonts?.load('800 24px "Archivo Variable"').catch(() => {});
  const { logo, type, gap, left, middle } = watermarkSpot(width, height);
  const card = new OffscreenCanvas(width, height);
  const c = card.getContext('2d');
  c.shadowColor = 'rgba(0,0,0,0.25)';
  c.shadowBlur = Math.max(1, logo * 0.06);

  // A soft light centre, so the small round logo reads as a bright badge like the app icon.
  c.globalAlpha = 0.6;
  c.fillStyle = '#ffffff';
  c.beginPath();
  c.arc(left + logo / 2, middle, logo * 0.24, 0, Math.PI * 2);
  c.fill();
  c.globalAlpha = WATERMARK.logoAlpha;
  c.save();
  c.translate(left, middle - logo / 2);
  c.scale(logo / 226, logo / 226);
  c.translate(-6, -6);
  for (const [x, y, r, green] of DOTS) {
    c.fillStyle = green ? brand.logoA : brand.logoB;
    c.beginPath();
    c.arc(x, y, r * 1.28, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();

  c.globalAlpha = WATERMARK.textAlpha;
  c.fillStyle = WATERMARK.text;
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.font = `800 ${type}px "Archivo Variable", "Archivo", system-ui, sans-serif`;
  c.fillText('Prompter9', left + logo + gap, middle);

  return (ctx, w, h) => ctx.drawImage(card, 0, 0, w, h);
}
