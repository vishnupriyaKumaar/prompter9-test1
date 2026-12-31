// Turns one background colour into the app's whole palette: panels, text, buttons, glows,
// the logo and the app icon. Every colour is checked for contrast, so any choice stays readable.
import DOTS from '../components/logoDots.json';

export const DEFAULT_BG = '#E7FAF8'; // light aqua: the app's own look
export const OLD_DARK_BG = '#07040F';

export const PRESETS = [
  ['#E7FAF8', 'Aqua'], ['#F6F4FC', 'Lavender'], ['#07040F', 'Night violet'], ['#050B1A', 'Midnight blue'], ['#03140C', 'Forest'], ['#141414', 'Charcoal'],
  ['#1C0509', 'Maroon'], ['#021618', 'Deep teal'], ['#2A0F5C', 'Royal purple'], ['#3A1A00', 'Coffee'],
  ['#F6F1E7', 'Ivory'], ['#E7F0FF', 'Sky'], ['#FDE7EE', 'Rose'], ['#E4F6EC', 'Mint'],
];

/* Colour arithmetic */
const clamp01 = (v) => Math.min(1, Math.max(0, v));
export function toRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, '$&$&') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (rgb) => `#${rgb.map((v) => Math.round(clamp01(v / 255) * 255).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
export const mix = (a, b, t) => toHex(toRgb(a).map((v, i) => v + (toRgb(b)[i] - v) * t));
function luminance(hex) {
  const [r, g, b] = toRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
function toHsl(hex) {
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hsl(h, s, l) {
  h = ((h % 360) + 360) % 360;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return toHex([f(0), f(8), f(4)].map((v) => v * 255));
}

/** Moves a colour lighter or darker until it reaches the contrast asked for. */
function readable(color, against, ratio) {
  const [h, s, l] = toHsl(color);
  const lighter = luminance(against) < 0.25;
  let L = l;
  let out = color;
  for (let i = 0; i < 40 && contrast(out, against) < ratio; i++) {
    L = clamp01(L + (lighter ? 0.02 : -0.02));
    out = hsl(h, s, L);
  }
  return out;
}

// The original look, kept exactly.
const ORIGINAL = {
  bg: '#07040F', panel: '#130F24', raised: '#1F1A38', line: '#342D58', ink: '#F5F3FF', mute: '#ADA6CF',
  violet: '#7B4DFF', lilac: '#C3B1FF', blue: '#4AA8FF', cue: '#FFD32A', cuetext: '#FFD32A', onaccent: '#FFFFFF',
  logoA: '#3FD24E', logoB: '#E3E8F5', dotA: '#36C546', dotB: '#9AA3D6', dotC: '#7B5CFF', light: false,
};

// The light look the app opens with, tuned by hand. `violet` is the main colour (buttons, icons,
// sliders) and `lilac` its darker shade for small text. The same colour is --brand in index.css.
const LIGHT = {
  bg: '#E7FAF8', panel: '#FFFFFF', raised: '#EAF6F4', line: '#CDE7E3', ink: '#1A1430', mute: '#5E5779',
  violet: '#12A392', lilac: '#0B6B60', blue: '#1D6ED0', cue: '#FFC21A', cuetext: '#8A5A00', onaccent: '#FFFFFF',
  logoA: '#19A332', logoB: '#3A3354', dotA: '#19A332', dotB: '#8C85A8', dotC: '#12A392', light: true,
};

export function makeTheme(input = DEFAULT_BG) {
  const bg = /^#[0-9a-f]{6}$/i.test(input) ? input.toUpperCase() : DEFAULT_BG;
  if (bg === DEFAULT_BG) return { ...LIGHT };
  if (bg === OLD_DARK_BG) return { ...ORIGINAL };
  const [h, s] = toHsl(bg);
  const light = luminance(bg) > 0.3;
  const grey = s < 0.12;
  const ink = readable(light ? hsl(h, grey ? 0 : 0.35, 0.12) : hsl(h, grey ? 0 : 0.5, 0.97), bg, 12);
  const mute = readable(mix(ink, bg, 0.38), bg, 4.6);
  const panel = light ? mix(bg, '#FFFFFF', 0.55) : mix(bg, ink, 0.065);
  const raised = light ? mix(bg, '#FFFFFF', 0.85) : mix(bg, ink, 0.12);
  const line = mix(panel, ink, light ? 0.2 : 0.16);

  // The accent keeps the background's own hue where it can, and turns to its opposite where it can't.
  const tries = (grey ? [262] : [h, h + 180, h + 135, h - 135]).map((hue) => (light ? hsl(hue, 0.8, 0.46) : hsl(hue, 0.9, 0.64)));
  let violet = tries.find((c) => contrast(c, bg) >= 3) || readable(tries[0], bg, 3);
  if (contrast(violet, bg) < 3) violet = readable(violet, bg, 3);
  const [ah] = toHsl(violet);
  const onaccent = contrast(violet, '#FFFFFF') >= 3.2 ? '#FFFFFF' : '#000000';
  const lilac = readable(light ? hsl(ah, 0.6, 0.38) : hsl(ah, 0.85, 0.82), bg, 4.6);
  const blue = readable(light ? hsl(ah + 45, 0.85, 0.38) : hsl(ah + 45, 0.95, 0.66), bg, 4.6);
  const cue = light ? '#FFC21A' : '#FFD32A';
  const cuetext = readable(light ? '#9A6700' : '#FFD32A', bg, 4.6);
  const logoA = readable(grey ? hsl(140, 0.65, light ? 0.4 : 0.55) : hsl(ah + 150, 0.75, light ? 0.4 : 0.58), bg, 3);
  const logoB = mix(ink, bg, 0.3);
  return { bg, panel, raised, line, ink, mute, violet, lilac, blue, cue, cuetext, onaccent, logoA, logoB, dotA: logoA, dotB: mute, dotC: violet, light };
}

/** A dark version for places that sit on camera pictures, such as the studio. */
export function darkTheme(theme) {
  if (!theme.light) return theme;
  const [h, s] = toHsl(theme.bg);
  return makeTheme(hsl(h, Math.min(s, 0.7), 0.06));
}

export const themeVars = (t) => ({
  '--color-panel': t.panel, '--color-raised': t.raised, '--color-line': t.line, '--color-ink': t.ink,
  '--color-mute': t.mute, '--color-violet': t.violet, '--color-lilac': t.lilac, '--color-blue': t.blue,
  '--color-cue': t.cue, '--color-cuetext': t.cuetext, '--color-onaccent': t.onaccent,
  '--bg': t.bg, '--logo-a': t.logoA, '--logo-b': t.logoB,
  '--glass': t.light ? `color-mix(in srgb, ${t.panel} 82%, transparent)` : `color-mix(in srgb, ${t.panel} 90%, transparent)`,
  '--shade': t.light ? 'rgb(40 30 80 / 0.14)' : 'rgb(0 0 0 / 0.35)',
  colorScheme: t.light ? 'light' : 'dark',
});

/** Applies a theme to the page, the browser bar and the app icon. */
export function applyTheme(t) {
  const root = document.documentElement;
  Object.entries(themeVars(t)).forEach(([k, v]) => (k.startsWith('--') ? root.style.setProperty(k, v) : (root.style.colorScheme = v)));
  root.dataset.light = t.light ? 'yes' : 'no';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', t.bg);
  const icon = drawIcon(t, 180);
  for (const rel of ['icon', 'apple-touch-icon']) {
    const link = document.querySelector(`link[rel="${rel}"]`);
    if (link) {
      link.type = 'image/png';
      link.href = icon;
    }
  }
}

/** The logo on a background of the theme's colour, as a PNG address. */
export function drawIcon(t, size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size * 0.45, 0, size / 2, size / 2, size * 0.75);
  g.addColorStop(0, mix(t.bg, t.violet, t.light ? 0.15 : 0.3));
  g.addColorStop(1, t.bg);
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  const k = (size * 0.8) / 226;
  for (const [dx, dy, r, green] of DOTS) {
    x.fillStyle = green ? t.logoA : t.logoB;
    x.beginPath();
    x.arc(size * 0.1 + (dx - 6) * k, size * 0.1 + (dy - 6) * k, r * 1.2 * k, 0, 7);
    x.fill();
  }
  return c.toDataURL('image/png');
}