// Finds the speaker's place in the script from speech-recognition text.

// Tamil, Devanagari and other Indian digits become 0-9, so "௧௨" and "12" match.
const DIGIT_ZEROS = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0x0660, 0x06f0, 0x1c50, 0xabf0];
const asciiDigits = (s) => s.replace(/\p{Nd}/gu, (d) => {
  const c = d.codePointAt(0);
  const zero = DIGIT_ZEROS.find((z) => c >= z && c <= z + 9);
  return zero === undefined ? d : String(c - zero);
});

export const normalize = (s) =>
  asciiDigits(s.normalize('NFKC').toLowerCase()).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim().split(' ').filter(Boolean);

const LATIN = /^[\p{Script=Latin}\d]+$/u;

// Speech engines write numbers as digits ("12") while scripts often spell them ("twelve"), and
// the other way round. In English both sides are turned into words, so they always match.
const ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const TENS = ' ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
export function numberWords(n) {
  if (n < 20) return [ONES[n]];
  if (n < 100) return [TENS[Math.floor(n / 10)], ...(n % 10 ? [ONES[n % 10]] : [])];
  if (n < 1000) return [ONES[Math.floor(n / 100)], 'hundred', ...(n % 100 ? numberWords(n % 100) : [])];
  for (const [size, name] of [[1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']]) {
    if (n >= size) return [...numberWords(Math.floor(n / size)), name, ...(n % size ? numberWords(n % size) : [])];
  }
  return [String(n)];
}
/** Tokens as they would be said in English: "12" becomes "twelve", "1,500" becomes "one thousand five hundred". */
export function spoken(tokens) {
  return tokens.flatMap((t) => (/^\d{1,9}$/.test(t) && !(t.length > 1 && t.startsWith('0')) ? numberWords(Number(t)) : [t]));
}
const joinThousands = (s) => s.replace(/(\d),(?=\d{3}\b)/g, '$1');

export function similarity(a, b) {
  if (a === b) return 1;
  // Tamil and Hindi recognisers often change a word's ending ("திட்டத்தை" heard as "திட்டத்த").
  const indic = !LATIN.test(a) || !LATIN.test(b);
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  if (indic && short.length >= 3 && long.startsWith(short.slice(0, Math.max(3, Math.ceil(long.length * 0.6))))) return 0.8;
  const len = Math.max(a.length, b.length);
  if (len < (indic ? 3 : 4) || Math.abs(a.length - b.length) > (indic ? 4 : 3)) return 0;
  // Levenshtein, for small recognition slips such as "presenter" / "presenters"
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  const s = 1 - prev[b.length] / len;
  return s >= (indic ? 0.6 : 0.7) ? s : 0;
}

const TAIL = 8;
// Keeping pace: speech engines return each word a moment after it is said, so while you are
// talking the text carries on at your own speed from the last recognised word, and stops the
// moment you stop. Only recognised words ever start it moving.
const PACE_TALKING = 1.8; // seconds it may carry on while the microphone hears you speaking
const PACE_UNKNOWN = 0.7; // the same where the microphone level cannot be read
const PACE_QUIET = 0.1; // and after you have gone quiet
const AHEAD_TALKING = 4; // at most this many words beyond the last recognised word
const AHEAD_UNKNOWN = 1;
const SKIP_MATCHES = 4; // a jump to another paragraph needs at least this many recognised words in a row
const SKIP_EVERY = 0.4; // seconds between whole-script searches

export class VoiceFollower {
  /** @param words the script's words, as from tokenize() */
  constructor(words, wpm = 130) {
    this.tokens = [];
    const latin = words.slice(0, 300).filter((w) => /\p{Script=Latin}/u.test(w.text)).length;
    this.english = latin > Math.min(300, words.length) * 0.6;
    this.words = (text) => (this.english ? spoken(normalize(joinThousands(text))) : normalize(text));
    words.forEach((w, i) => this.words(w.text).forEach((t) => this.tokens.push({ t, word: i })));
    this.total = words.length;
    this.defaultRate = wpm / 60;
    this.rate = this.defaultRate;
    this.seek(0);
  }

  seek(wordPos) {
    const i = this.tokens.findIndex((t) => t.word >= Math.floor(wordPos));
    this.index = i < 0 ? this.tokens.length : i; // the next token we expect to hear
    this.heard = wordPos;
    this.heardAt = -Infinity;
    this.talking = null; // set every frame from the microphone: true, false, or null when unknown
    this.history = [];
    this.lastTail = '';
    this.searchedAt = -Infinity;
    this.hitAt = -Infinity; // when a recognised word last matched the script
    this.looseAt = -Infinity;
  }

  /**
   * Feed the latest transcript (interim or final). Returns true if the position moved.
   * @param lag seconds between saying the last word and receiving it, when the engine knows
   */
  feed(transcript, now, lag = 0) {
    const tail = this.words(transcript).slice(-TAIL);
    const key = tail.join(' ');
    if (!tail.length || key === this.lastTail) return false;
    this.lastTail = key;

    // Near the reading place first. Nothing there: the speaker may have skipped one or more
    // paragraphs, so search the whole script, where only a run of several recognised words counts.
    let hit = this.#align(tail, Math.max(0, this.index - 14), Math.min(this.tokens.length, this.index + 60), now);
    if (!hit && tail.length >= SKIP_MATCHES && now - this.searchedAt >= SKIP_EVERY) {
      this.searchedAt = now;
      hit = this.#align(tail, 0, this.tokens.length, now, SKIP_MATCHES);
    }
    // Lost in a long take: words keep coming but none has matched for two seconds (many words
    // misheard, a strong accent, a noisy room). Look further ahead with a looser test: three
    // roughly matching words. Only ahead: going back needs the strict test above.
    if (!hit && tail.length >= 3 && now - this.hitAt > 2 && now - this.looseAt >= 0.5) {
      this.looseAt = now;
      hit = this.#align(tail, Math.max(0, this.index - 3), Math.min(this.tokens.length, this.index + 250), now, 3, true);
    }
    if (hit === this.index) this.hitAt = now; // still in the right place
    if (!hit || hit === this.index) return false;
    this.hitAt = now;
    this.index = hit;
    this.heard = hit < this.tokens.length ? this.tokens[hit].word : this.total;
    this.heardAt = now - Math.max(0, Math.min(2, lag || 0)); // when the word was said, not when it arrived
    this.#updateRate(now);
    return true;
  }

  // Local alignment of the last few spoken words against a window of the script.
  // Far jumps need more matching words than small steps, so a lone "the" can't skip a page.
  #align(tail, from, to, now, minMatches = 0, loose = false) {
    let best = null;
    const one = this.heardAt > now - 2.5 ? 1 : 2; // after a silence, one matching word may be chance
    // How far the speaker can have read since the last recognised word, at their own pace.
    const since = Number.isFinite(this.heardAt) ? Math.max(0, now - this.heardAt) : 0;
    const expected = Math.min(40, 2 + this.rate * since * 1.3);
    const m = tail.length;
    let prev = Array.from({ length: m + 1 }, () => ({ s: 0, n: 0 }));
    for (let j = from; j < to; j++) {
      const row = [{ s: 0, n: 0 }];
      for (let i = 1; i <= m; i++) {
        const sim = similarity(tail[i - 1], this.tokens[j].t);
        const d = prev[i - 1];
        const options = [
          { s: 0, n: 0 },
          sim ? { s: d.s + 2 * sim, n: d.n + 1, hit: true } : { s: d.s - 1, n: d.n },
          { s: prev[i].s - 0.7, n: prev[i].n },
          { s: row[i - 1].s - 0.7, n: row[i - 1].n },
        ];
        const cell = options.reduce((a, b) => (b.s > a.s ? b : a));
        row.push(cell);
        if (!cell.hit || i < m - 1) continue;
        const end = j + 1;
        const jump = end - this.index;
        // The exact next word of the script starts the text at once, even after a pause.
        const next = jump === 1 && cell.n >= 1 && cell.s >= 2;
        // Steps the speaker can have read are easy; a place further ahead than that (often the same
        // words in the next paragraph) needs more proof, and the nearest consistent place wins.
        const beyond = Math.max(0, jump - expected);
        // Going far back (the speaker returned to re-read) needs five words in a row: the same
        // sentence can appear in several paragraphs of a long script.
        const need = Math.max(minMatches, jump < -40 ? 5 : jump < -1 ? 4 : jump <= 3 ? (next ? 1 : one) : beyond <= 2 ? 2 : beyond <= 12 ? 3 : 4);
        // The words must also sit together: "for" and "today" from two parts of a sentence prove nothing.
        if (cell.n < need || (need > 1 && cell.s < (loose ? need * 1.3 : need * 2 - 0.5))) continue;
        // One short word alone ("a", "of", "is", a cough heard as "uh") never moves the text.
        if (cell.n === 1 && this.tokens[j].t.length < 3) continue;
        // Where a phrase appears twice, the place ahead of the reader wins over one behind.
        const score = cell.s - Math.abs(jump - 1) * 0.04 - beyond * 0.15 - (jump < 0 ? 1.5 : 0) - (m - i) * 0.5;
        if (!best || score > best.score) best = { score, end };
      }
      prev = row;
    }
    return best && best.end;
  }

  #updateRate(now) {
    const last = this.history[this.history.length - 1];
    if (last && (this.heard < last.pos || this.heard - last.pos > 8)) this.history = [];
    this.history.push({ now, pos: this.heard });
    while (this.history.length > 2 && now - this.history[0].now > 6) this.history.shift();
    const first = this.history[0];
    if (now - first.now > 1) {
      const measured = Math.min(5, Math.max(0.6, (this.heard - first.pos) / (now - first.now)));
      this.rate += (measured - this.rate) * 0.35;
    }
  }

  get wpm() {
    return Math.round(this.rate * 60);
  }

  /**
   * Where the text should be now: the word after the last one recognised, carried on at your
   * speaking rate for as long as you keep talking (up to three words), so it moves with you
   * instead of a line behind. When you go quiet it stops where it is.
   */
  targetAt(now) {
    const since = now - this.heardAt;
    if (!Number.isFinite(since) || since < 0) return this.heard; // nothing recognised yet: nothing moves
    const t = this.talking;
    const window = t === true ? PACE_TALKING : t === false ? PACE_QUIET : PACE_UNKNOWN;
    const ahead = t === true ? AHEAD_TALKING : AHEAD_UNKNOWN;
    return Math.min(this.total, this.heard + Math.min(this.rate * Math.min(since, window), ahead));
  }
}

// Spoken commands in English, Tamil and Hindi. Endings vary in speech, so Tamil and Hindi
// phrases match on their stems.
const COMMANDS = [
  ['stop-recording', /\b(stop|end|finish) (the )?recording\b/, ['பதிவை நிறுத்து', 'பதிவு நிறுத்து', 'ரெக்கார்டிங் நிறுத்து', 'ரெக்கார்டிங்கை நிறுத்து'], ['रिकॉर्डिंग बंद', 'रिकॉर्डिंग रोक']],
  ['start-recording', /\b(start|begin) (the )?recording\b/, ['பதிவைத் தொடங்கு', 'பதிவை தொடங்கு', 'பதிவு தொடங்கு', 'ரெக்கார்டிங் தொடங்கு', 'ரெக்கார்டிங் ஆரம்பி'], ['रिकॉर्डिंग शुरू', 'रिकॉर्डिंग चालू']],
  ['pause-script', /\bpause (the )?(script|scroll|scrolling)\b/, ['ஸ்கிரிப்ட் நிறுத்து', 'ஸ்கிரிப்டை நிறுத்து', 'இடைநிறுத்து'], ['स्क्रिप्ट रोक', 'रुको']],
  ['resume-script', /\b(resume|continue) (the )?(script|scroll|scrolling)\b/, ['ஸ்கிரிப்ட் தொடர்', 'ஸ்கிரிப்டை தொடர்', 'தொடரவும்'], ['स्क्रिप्ट जारी', 'जारी रखो']],
  ['restart-script', /\b(restart|re start) (the )?script\b/, ['மீண்டும் தொடங்கு', 'திரும்ப தொடங்கு'], ['फिर से शुरू', 'दोबारा शुरू']],
  ['speed-up', /\b(speed up|go faster)\b/, ['வேகமாக', 'வேகம் கூட்டு'], ['तेज़ करो', 'तेज करो', 'स्पीड बढ़ा']],
  ['slow-down', /\b(slow down|go slower)\b/, ['மெதுவாக', 'வேகம் குறை'], ['धीरे करो', 'धीमा करो', 'स्पीड कम']],
];

const said = (text, phrases) => phrases.some((p) => text.includes(normalize(p).join(' ')));

/** Returns a command id, or null. Phrases that the nearby script itself contains are ignored. */
export function matchCommand(transcript, nearbyScript = '') {
  const heard = normalize(transcript).slice(-6).join(' ');
  const script = normalize(nearbyScript).join(' ');
  for (const [id, re, ta, hi] of COMMANDS) {
    if (re.test(heard) && !re.test(script)) return id;
    if (said(heard, [...ta, ...hi]) && !said(script, [...ta, ...hi])) return id;
  }
  return null;
}

// Which recognition language suits a script's own letters.
const SCRIPTS = [
  [/\p{Script=Tamil}/u, 'ta-IN'], [/\p{Script=Devanagari}/u, 'hi-IN'], [/\p{Script=Telugu}/u, 'te-IN'],
  [/\p{Script=Kannada}/u, 'kn-IN'], [/\p{Script=Malayalam}/u, 'ml-IN'], [/\p{Script=Bengali}/u, 'bn-IN'],
  [/\p{Script=Gujarati}/u, 'gu-IN'], [/\p{Script=Gurmukhi}/u, 'pa-Guru-IN'], [/\p{Script=Oriya}/u, 'or-IN'],
  [/\p{Script=Arabic}/u, 'ur-IN'], [/\p{Script=Ol_Chiki}/u, 'sat-IN'], [/\p{Script=Meetei_Mayek}/u, 'mni-IN'],
  [/\p{Script=Latin}/u, 'en-IN'],
];

/**
 * The language to listen in. A Tamil script is heard in Tamil and a Hindi one in Hindi,
 * whatever Settings says, because an English recogniser never writes Tamil words.
 * The setting decides when it matches the script's letters (Marathi for Devanagari, say).
 */
export function listenLanguage(words, chosen) {
  const counts = new Map();
  for (const w of words.slice(0, 400)) {
    for (const ch of w.text) {
      const found = SCRIPTS.find(([re]) => re.test(ch));
      if (found) counts.set(found[1], (counts.get(found[1]) || 0) + 1);
    }
  }
  const [main] = [...counts].sort((x, y) => y[1] - x[1])[0] || [];
  if (!main) return chosen;
  const sameLetters = (lang) => SCRIPTS.find(([, l]) => l === main)?.[0].test(SAMPLE[lang.split('-')[0]] || 'a');
  return sameLetters(chosen) ? chosen : main;
}
const SAMPLE = {
  ta: 'த', hi: 'न', mr: 'न', ne: 'न', mai: 'न', kok: 'न', sa: 'न', doi: 'न', brx: 'न', te: 'త', kn: 'ಕ', ml: 'മ',
  bn: 'ক', as: 'ক', gu: 'ક', pa: 'ਕ', or: 'କ', ur: 'ک', ks: 'ک', sd: 'ڪ', ar: 'ع', sat: 'ᱚ', mni: 'ꯀ',
};

// Browser speech engines know the large Indian languages. For the others, listen with the
// closest one that writes the same letters, and follow sound alone where there is none.
const NEAREST = { mai: 'hi-IN', doi: 'hi-IN', brx: 'hi-IN', sa: 'hi-IN', kok: 'mr-IN', ks: 'ur-IN', sd: 'ur-IN' };
const SOUND_ONLY = new Set(['sat', 'mni']);
/** The language code to hand to the recogniser for a chosen language. */
export const hearAs = (lang) => NEAREST[lang.split('-')[0]] || lang;
/** True when no browser recogniser writes this language's letters (Deepgram may still). */
export const soundOnly = (lang) => SOUND_ONLY.has(lang.split('-')[0]);

export const languageName = (code) => LANGUAGES.find(([c]) => c === code)?.[1] || code;

export const LANGUAGES = [
  ['en-IN', 'English (India)'], ['en-US', 'English (US)'], ['en-GB', 'English (UK)'],
  // The 22 languages of India's Eighth Schedule. Browsers recognise most of the large ones; where a
  // browser cannot, AI Auto Sync needs word listening (Deepgram), or Manual or Timed.
  ['as-IN', 'Assamese'], ['bn-IN', 'Bengali'], ['brx-IN', 'Bodo'], ['doi-IN', 'Dogri'], ['gu-IN', 'Gujarati'],
  ['hi-IN', 'Hindi'], ['kn-IN', 'Kannada'], ['ks-IN', 'Kashmiri'], ['kok-IN', 'Konkani'], ['mai-IN', 'Maithili'],
  ['ml-IN', 'Malayalam'], ['mni-IN', 'Manipuri'], ['mr-IN', 'Marathi'], ['ne-NP', 'Nepali'], ['or-IN', 'Odia'],
  ['pa-Guru-IN', 'Punjabi'], ['sa-IN', 'Sanskrit'], ['sat-IN', 'Santali'], ['sd-IN', 'Sindhi'], ['ta-IN', 'Tamil'],
  ['te-IN', 'Telugu'], ['ur-IN', 'Urdu'],
  ['es-ES', 'Spanish'], ['fr-FR', 'French'], ['de-DE', 'German'], ['pt-BR', 'Portuguese (Brazil)'], ['ar-SA', 'Arabic'],
];

const Recognition = () => globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const speechSupported = () => Boolean(Recognition());

const FATAL = {
  'not-allowed': 'Speech recognition was blocked. Allow the microphone for this site, then try again.',
  'service-not-allowed': 'This browser does not allow speech recognition here.',
  'language-not-supported': 'This browser cannot recognise words in this language. AI Auto Sync waits for word listening; or choose Manual or Timed.',
  'audio-capture': 'No microphone was found for speech recognition.',
};

// Phone speech engines often stop answering after their first session on a page.
// The studio reloads the page before a new take when this is true.
let used = false;
export const speechUsed = () => used;

const apple = typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/**
 * Keeps the browser's recogniser running. It stops itself after silences, so restart it.
 * Each session starts empty, so the last few finished phrases are carried over: the follower
 * always gets the latest words with some context, on every phone.
 */
export class SpeechListener {
  constructor({ lang, onText, onFatal, onStatus }) {
    Object.assign(this, { lang, onText, onFatal, onStatus });
    this.active = false;
    this.fails = 0;
    this.said = [];
    this.results = 0;
    // iPhone's engine goes deaf when a session is cut short, and on iOS 27 often after its first
    // session, so there a session is never cut short and is kept going as long as it lasts.
    this.gentle = apple;
  }

  start() {
    const Ctor = Recognition();
    if (!Ctor) {
      this.onFatal?.('This browser has no speech recognition. Use Chrome, Edge or Safari, or switch to timed scrolling.');
      return;
    }
    this.active = true;
    used = true;
    this.lastHeard ??= performance.now();
    clearTimeout(this.timer);
    this.timer = null;
    // Never two at once: an engine being replaced is stopped, and its events are ignored.
    const before = this.rec;
    this.rec = null;
    try {
      before?.abort();
    } catch {
      /* not running */
    }
    const rec = new Ctor();
    this.rec = rec;
    this.running = false;
    this.startedAt = performance.now();
    rec.lang = this.lang;
    rec.continuous = true;
    rec.interimResults = true;
    rec.onstart = () => {
      this.running = true;
      this.onStatus?.('listening');
    };
    let finals = [];
    rec.onresult = (e) => {
      if (rec !== this.rec) return;
      this.fails = 0;
      this.results++;
      this.lastHeard = performance.now();
      // Android's engine repeats the whole sentence in each new result ("hello", "hello world"…):
      // a result that the next one starts with is left out, so words are not doubled.
      const recent = [];
      for (let i = Math.max(0, e.results.length - 4); i < e.results.length; i++) {
        const t = e.results[i][0].transcript.trim();
        const next = i + 1 < e.results.length ? e.results[i + 1][0].transcript.trim() : '';
        if (t && !(next && next.toLowerCase().startsWith(t.toLowerCase()))) recent.push(t);
      }
      const last = e.results[e.results.length - 1];
      if (last.isFinal) finals = [...finals, last[0].transcript].slice(-3);
      this.onText?.(`${this.said.join(' ')} ${recent.slice(-3).join(' ')}`.trim(), { isFinal: last.isFinal, latest: last[0].transcript });
    };
    rec.onerror = (e) => {
      if (rec !== this.rec) return;
      // Before anything was ever heard, a blocked microphone is real: say so once.
      // Once it has heard words, the same errors are a phone taking a breath between sessions
      // (iPhone and Android raise them after long takes): never give up, just start again.
      if (FATAL[e.error] && (e.error === 'language-not-supported' || !this.results)) {
        this.active = false;
        this.onFatal?.(FATAL[e.error]);
      } else if (e.error !== 'no-speech' && e.error !== 'aborted') {
        this.fails = Math.min(this.fails + 1, 6);
        this.onStatus?.('reconnecting');
      }
    };
    rec.onend = () => {
      // Keep what this session heard, so the next one starts with context.
      if (finals.length && !this.forget) this.said = [...this.said, ...finals].slice(-3);
      this.forget = false;
      if (rec !== this.rec) return undefined;
      this.running = false;
      if (!this.active) return this.onStatus?.('off');
      this.#again(Math.min(4000, 150 * (1 + this.fails * 3)));
      return undefined;
    };
    try {
      rec.start();
    } catch {
      this.#again(800); // the engine was busy: a fresh one in a moment
    }
    // A heartbeat: an engine that never started, or ended without saying so, is replaced.
    clearInterval(this.beat);
    this.beat = setInterval(() => {
      if (!this.active) return clearInterval(this.beat);
      const idle = !this.running && !this.timer && performance.now() - this.startedAt > 4000;
      if (idle) this.#again(0);
    }, 2000);
  }

  #again(ms) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      if (this.active) this.start();
    }, ms);
  }

  /** Seconds since the recogniser last returned anything. */
  get quietFor() {
    return (performance.now() - (this.lastHeard ?? performance.now())) / 1000;
  }

  /**
   * Forgets what was heard so far, e.g. after the reader moves to another place.
   * With `hard`, also replaces a recogniser that has stopped hearing (after a short rest on iPhone).
   */
  restart(hard = false) {
    this.lastHeard = performance.now();
    this.said = [];
    this.forget = true;
    if (!this.active) return;
    if (this.gentle && !hard) return; // cutting an iPhone session short makes it deaf
    const old = this.rec;
    this.rec = null;
    this.running = false;
    try {
      old?.abort();
    } catch {
      /* not running */
    }
    this.#again(this.gentle ? 1200 : 200);
  }

  stop() {
    this.active = false;
    clearTimeout(this.timer);
    clearInterval(this.beat);
    const old = this.rec;
    this.rec = null;
    try {
      old?.abort();
    } catch {
      /* not running */
    }
  }
}
