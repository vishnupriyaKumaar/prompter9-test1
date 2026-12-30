// Keeps the script readable against what is behind it, above all the clothes you are wearing.
// A few times a second the camera picture is shrunk to a few hundred pixels, the main colours
// of the part behind the text and of your top are found, and if the chosen text colour is too
// close to any of them (yellow words on a yellow shirt), a clearly different colour is used.

// Light colours for dark backgrounds, deep ones (drawn with a light edge) for light backgrounds.
export const PALETTE = ['#FFFFFF', '#FFD32A', '#7CC0FF', '#9CF0B5', '#FF9EC7', '#FFA24C', '#14102A', '#1E3A8A', '#6B1D4F', '#0F5132'];
const GOOD = 42; // colour difference (CIE Lab) that reads clearly against a background

function srgbToLab([r, g, b]) {
  const lin = (c) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (841 / 108) * t + 4 / 29);
  const x = f((R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047);
  const y = f(R * 0.2126 + G * 0.7152 + B * 0.0722);
  const z = f((R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const hexRgb = (hex) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const difference = (a, b) => {
  const [p, q] = [srgbToLab(a), srgbToLab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
};

/** The main colours in a block of pixels, with their share: [{ rgb, share }], largest first. */
export function mainColours(data) {
  const buckets = new Map();
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    const key = ((data[i] >> 5) << 6) | ((data[i + 1] >> 5) << 3) | (data[i + 2] >> 5); // 8 levels per channel
    const b = buckets.get(key) || { r: 0, g: 0, b: 0, n: 0 };
    b.r += data[i];
    b.g += data[i + 1];
    b.b += data[i + 2];
    b.n++;
    buckets.set(key, b);
    n++;
  }
  return [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, 4)
    .map((b) => ({ rgb: [b.r / b.n, b.g / b.n, b.b / b.n], share: b.n / n }))
    .filter((c) => c.share > 0.08);
}

/** How well a colour stands out from every main colour behind it (higher is better). */
export function standOut(hex, colours) {
  const rgb = hexRgb(hex);
  return colours.length ? Math.min(...colours.map((c) => difference(rgb, c.rgb))) : 100;
}

/**
 * The text and highlight colours to use against these background colours. The user's own
 * choice stays whenever it already stands out.
 */
export function chooseColours(colours, preferred, preferredHighlight) {
  const ranked = PALETTE.map((c) => [c, standOut(c, colours)]).sort((a, b) => b[1] - a[1]);
  const color = standOut(preferred, colours) >= GOOD ? preferred : ranked[0][0];
  const apart = (c) => difference(hexRgb(c), hexRgb(color)) > 35;
  const highlight = standOut(preferredHighlight, colours) >= GOOD && apart(preferredHighlight)
    ? preferredHighlight
    : (ranked.find(([c]) => apart(c)) || ranked[1])[0];
  return { color, highlight };
}

/**
 * Watches the camera picture. `area()` returns the part of the frame behind the text as
 * fractions { top, bottom } of its height. Calls onChange({ color, highlight }) when a change
 * has held for two looks in a row, so the text never flickers between colours.
 */
export function watchColours(video, { area, preferred, onChange, every = 700 }) {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let pending = null;
  let current = null;
  const look = () => {
    if (!video.videoWidth) return;
    const w = 48;
    const h = Math.round((w * video.videoHeight) / video.videoWidth);
    canvas.width = w;
    canvas.height = h;
    ctx.drawImage(video, 0, 0, w, h);
    const { top, bottom } = area();
    const y0 = Math.max(0, Math.floor(top * h));
    const y1 = Math.min(h, Math.ceil(bottom * h));
    // Behind the text, and your top: the lower middle of the picture.
    const behind = y1 > y0 ? mainColours(ctx.getImageData(Math.round(w * 0.08), y0, Math.round(w * 0.84), y1 - y0).data) : [];
    const shirtTop = Math.floor(h * 0.6);
    const shirt = mainColours(ctx.getImageData(Math.round(w * 0.25), shirtTop, Math.round(w * 0.5), h - shirtTop).data);
    const all = [...behind, ...shirt.map((c) => ({ ...c, share: c.share * 1.2 }))];
    const p = preferred();
    const next = chooseColours(all, p.color, p.highlight);
    const key = `${next.color}|${next.highlight}`;
    if (key === current) {
      pending = null;
      return;
    }
    if (pending === key) {
      current = key;
      pending = null;
      onChange(next);
    } else pending = key;
  };
  const timer = setInterval(() => {
    try {
      look();
    } catch {
      /* a frame that cannot be read yet */
    }
  }, every);
  return { stop: () => clearInterval(timer) };
}
