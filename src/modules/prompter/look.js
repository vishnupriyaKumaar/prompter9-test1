// Every visual and timing choice for the prompter. Scripts store only what they override.
export const DEFAULT_LOOK = {
  mode: 'timed', // 'manual' | 'timed' | 'voice'
  wpm: 130,
  startDelay: 1,
  countdown: 3,
  direction: 'up',
  position: 'full',
  align: 'center',
  textWidth: 82,
  readLine: 34,
  fontFamily: 'Archivo',
  fontSize: 42,
  color: '#FFFFFF',
  bold: false,
  lineSpacing: 1.4,
  paraSpacing: 0.7,
  overlayOpacity: 100,
  textOpacity: 100,
  bgOpacity: 0,
  highlight: true,
  highlightColor: '#FFD32A',
  mirror: false,
  layout: 'over', // 'over': the script over the video; 'top': a black band at the top, video below it
  topLines: 6, // lines shown in the top band: the line being read and at least five more
  autoColor: true, // keep the text a different colour from the clothes behind it
};

/** Height of the black band in 'top' layout, in CSS pixels: the chosen number of lines plus breathing room. */
export const MIN_LINES = 6; // the line being read and the next five
export function topBandHeight(look, viewportHeight = 800) {
  const line = look.fontSize * look.lineSpacing;
  // Room for the line being read to slide on, two paragraph breaks, and a clear last line.
  const h = (Math.max(MIN_LINES, look.topLines) + 1.4) * line + 2 * look.fontSize * look.paraSpacing + look.fontSize * 0.9;
  return Math.round(Math.min(h, viewportHeight * 0.62));
}

/** The look used inside the band: the current line sits at the top, nearest the lens, with the next lines below it. */
export function bandLook(look, bandHeight) {
  const line = look.fontSize * look.lineSpacing;
  const readLine = Math.min(60, Math.max(5, ((look.fontSize * 0.45 + line * 0.5) / bandHeight) * 100));
  return { ...look, position: 'full', readLine, bgOpacity: 0, overlayOpacity: 100, textOpacity: 100 };
}

// Every Indian script, so a script in any of them draws in a proper font.
const INDIC = "'Noto Sans Bengali Variable', 'Noto Sans Telugu Variable', 'Noto Sans Kannada Variable', 'Noto Sans Malayalam Variable', 'Noto Sans Gujarati Variable', 'Noto Sans Gurmukhi Variable', 'Noto Sans Oriya Variable', 'Noto Naskh Arabic Variable', 'Noto Sans Ol Chiki', 'Noto Sans Meetei Mayek'";
export const FONTS = [
  { id: 'Archivo', label: 'Archivo', css: `'Archivo Variable', 'Noto Sans Tamil Variable', 'Noto Sans Devanagari Variable', ${INDIC}, sans-serif` },
  { id: 'Atkinson', label: 'Atkinson (easy to read)', css: `'Atkinson Hyperlegible', 'Noto Sans Tamil Variable', 'Noto Sans Devanagari Variable', ${INDIC}, sans-serif` },
  { id: 'Lora', label: 'Lora (serif)', css: `'Lora Variable', 'Noto Sans Tamil Variable', 'Noto Sans Devanagari Variable', ${INDIC}, serif` },
  { id: 'Tamil', label: 'Noto Sans Tamil', css: `'Noto Sans Tamil Variable', 'Noto Sans Devanagari Variable', ${INDIC}, 'Archivo Variable', sans-serif` },
  { id: 'Hindi', label: 'Noto Sans Devanagari', css: "'Noto Sans Devanagari Variable', 'Noto Sans Tamil Variable', 'Archivo Variable', sans-serif" },
  { id: 'Arial', label: 'Arial', css: `Arial, Helvetica, 'Noto Sans Tamil Variable', 'Noto Sans Devanagari Variable', ${INDIC}, sans-serif` },
  { id: 'Georgia', label: 'Georgia', css: `Georgia, 'Noto Sans Tamil Variable', 'Noto Sans Devanagari Variable', ${INDIC}, serif` },
  { id: 'Verdana', label: 'Verdana', css: `Verdana, 'Noto Sans Tamil Variable', 'Noto Sans Devanagari Variable', ${INDIC}, sans-serif` },
];

export const fontCss = (id) => (FONTS.find((f) => f.id === id) || FONTS[0]).css;
export const TEXT_COLORS = ['#FFFFFF', '#FFD32A', '#7CC0FF', '#C9B8FF', '#9CF0B5'];

/** Canvas only draws fonts that have finished loading. */
export async function loadLookFonts(look, sample = 'Aa அ न') {
  if (!document.fonts) return;
  const css = fontCss(look.fontFamily);
  await Promise.allSettled([`500 40px ${css}`, `700 40px ${css}`].map((f) => document.fonts.load(f, sample)));
}
