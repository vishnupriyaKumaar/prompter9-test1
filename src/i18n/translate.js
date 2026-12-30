// Shows the app in an Indian language by translating its text as it appears on screen.
// Anything inside translate="no" (scripts, titles, video names, the editor) is left as written.
import { PATTERNS, WORDS } from './words.js';
import { FALLBACK, MORE } from './more.js';

// English and the 22 languages of India's Eighth Schedule, each in its own script.
export const APP_LANGUAGES = [
  ['en', 'English'], ['ta', 'தமிழ்'], ['hi', 'हिन्दी'], ['te', 'తెలుగు'], ['kn', 'ಕನ್ನಡ'], ['ml', 'മലയാളം'],
  ['mr', 'मराठी'], ['bn', 'বাংলা'], ['gu', 'ગુજરાતી'], ['pa', 'ਪੰਜਾਬੀ'], ['or', 'ଓଡ଼ିଆ'], ['as', 'অসমীয়া'],
  ['ur', 'اردو'], ['ne', 'नेपाली'], ['kok', 'कोंकणी'], ['mai', 'मैथिली'], ['sa', 'संस्कृतम्'], ['doi', 'डोगरी'],
  ['brx', 'बड़ो'], ['ks', 'کٲشُر'], ['sd', 'سنڌي'], ['mni', 'মৈতৈলোন্'], ['sat', 'ᱥᱟᱱᱛᱟᱲᱤ'],
];
export const VOICE_FOR = Object.fromEntries(APP_LANGUAGES.map(([id]) => [id, {
  en: 'en-IN', ne: 'ne-NP', pa: 'pa-Guru-IN',
}[id] || `${id}-IN`]));
/** True when every line of the app is translated, not only the main screens. */
export const fullyTranslated = (lang) => ['en', 'ta', 'hi'].includes(lang);
const ATTRS = ['aria-label', 'title', 'placeholder', 'aria-valuetext'];

let index = -1; // 0 Tamil, 1 Hindi, -1 neither
let current = 'en';
const originals = new WeakMap(); // node -> its English text, so switching back is exact
const attrOriginals = new WeakMap();
let observer = null;

const ONE = { ta: 0, hi: 1 };
/** A line in another language: its own words, then a related language's, then English. */
function lookUp(key, lang) {
  for (let l = lang, hops = 0; l && hops < 3; l = FALLBACK[l], hops++) {
    const out = MORE[l]?.[key] ?? (ONE[l] !== undefined ? WORDS[key]?.[ONE[l]] : undefined);
    if (out !== undefined) return out;
  }
  return undefined;
}

export function translateText(english, i = index, lang = current) {
  if (i < 0 && lang === 'en') return english;
  const key = english.trim();
  if (!key || !/[A-Za-z]/.test(key)) return english;
  if (i < 0) {
    const out = lookUp(key, lang);
    return out === undefined ? english : english.replace(key, out);
  }
  let out = WORDS[key]?.[i];
  if (out === undefined) {
    for (const [re, make] of PATTERNS) {
      const m = key.match(re);
      if (m) {
        out = make(m, (s, j) => WORDS[s]?.[j] ?? s)[i];
        break;
      }
    }
  }
  if (out === undefined) return english;
  return english.replace(key, out);
}

/** The same, for a language that may not be switched on yet (during the render that switches it). */
export const translateFor = (english, lang) => translateText(english, ONE[lang] ?? -1, lang);

const skipped = (el) => el?.closest?.('[translate="no"], script, style, textarea, [contenteditable="true"]');

function doText(node) {
  const parent = node.parentElement;
  if (!parent || skipped(parent)) return;
  const now = node.nodeValue;
  const known = originals.get(node);
  // React wrote new English since we last looked
  const english = known && (now === known.out) ? known.en : now;
  const out = translateText(english);
  originals.set(node, { en: english, out });
  if (out !== now) node.nodeValue = out;
}

function doAttrs(el) {
  if (el.closest?.('[translate="no"]')) return;
  let saved = attrOriginals.get(el);
  for (const a of ATTRS) {
    const now = el.getAttribute(a);
    if (now === null) continue;
    saved ||= {};
    const known = saved[a];
    const english = known && now === known.out ? known.en : now;
    const out = translateText(english);
    saved[a] = { en: english, out };
    if (out !== now) el.setAttribute(a, out);
  }
  if (saved) attrOriginals.set(el, saved);
}

function walk(root) {
  if (root.nodeType === Node.TEXT_NODE) return doText(root);
  if (root.nodeType !== Node.ELEMENT_NODE) return undefined;
  doAttrs(root);
  const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) doText(n);
    else doAttrs(n);
  }
  return undefined;
}

let titleEnglish = typeof document === 'undefined' ? '' : document.title;
function doTitle() {
  const out = translateText(titleEnglish);
  if (document.title !== out) document.title = out;
}

/** Switches the whole app to a language from APP_LANGUAGES ('en', 'ta', 'te' …). */
export function setAppLanguage(lang) {
  index = ONE[lang] ?? -1;
  current = APP_LANGUAGES.some(([id]) => id === lang) ? lang : 'en';
  document.documentElement.lang = current;
  if (!observer) {
    observer = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') doText(m.target);
        else if (m.type === 'attributes') doAttrs(m.target);
        else m.addedNodes.forEach(walk);
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    new MutationObserver(() => {
      const t = document.title;
      const ours = translateText(titleEnglish);
      if (t !== ours) titleEnglish = t;
      doTitle();
    }).observe(document.querySelector('title'), { childList: true, characterData: true, subtree: true });
  }
  walk(document.body);
  doTitle();
}
