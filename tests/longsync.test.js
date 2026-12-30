// AI Auto Sync in long, continuous takes: it must never stop for good.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PrompterEngine } from '../src/modules/prompter/engine.js';
import { SpeechListener, VoiceFollower } from '../src/modules/prompter/voice.js';
import { textToDoc, tokenize } from '../src/modules/scripts/text.js';

// A long speech: 40 paragraphs, about 700 words, with plenty of repeated everyday words.
const TOPICS = ['education', 'farmers', 'health', 'roads', 'water', 'startups', 'women', 'youth', 'culture', 'technology'];
const para = (i) => `In part ${i + 1} we speak about ${TOPICS[i % 10]} because every family in our state deserves a better tomorrow and real opportunity number ${i + 1}.`;
const SCRIPT = Array.from({ length: 40 }, (_, i) => para(i)).join('\n\n');

// A tiny repeatable random number generator, so the test is the same every run.
function random(seed) {
  let x = seed;
  return () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648);
}
const JUNK = ['uh', 'and the', 'okay', 'ram', 'parts', 'speak a', 'hmm', 'better', 'state', 'we'];

function longTake({ misheard = 0.35, stalls = [], gap = 0.42, delay = 0.6, seed = 7, paras = 40 } = {}) {
  const { words } = tokenize(textToDoc(paras === 40 ? SCRIPT : Array.from({ length: paras }, (_, i) => para(i)).join('\n\n')));
  const follower = new VoiceFollower(words, 130);
  const engine = new PrompterEngine({ total: words.length, mode: 'voice' });
  engine.follower = follower;
  engine.play(0);
  const rnd = random(seed);
  const heard = [];
  const pending = [];
  let lastMove = 0;
  let longestStill = 0;
  let lastPos = 0;
  let backJumps = 0;
  let peak = 0;
  let returning = false;
  let said = 0;
  const speakEnd = words.length * gap;
  for (let t = 0; t < speakEnd + 3; t += 1 / 30) {
    // the speaker reads continuously
    while (said < words.length && said * gap <= t) {
      const w = words[said].text.replace(/[^\p{L}\p{N}]/gu, '');
      const stalled = stalls.some(([a, b]) => t >= a && t < b); // the engine returns nothing
      if (!stalled) pending.push([t + delay, rnd() < misheard ? JUNK[Math.floor(rnd() * JUNK.length)] : w]);
      said++;
    }
    while (pending.length && pending[0][0] <= t) {
      heard.push(...pending.shift()[1].split(' '));
      follower.feed(heard.slice(-12).join(' '), t, delay);
    }
    follower.talking = t < speakEnd;
    engine.tick(1 / 30, t);
    // the text ran ahead to a wrong place and came back (counted once per return)
    if (engine.pos < peak - 3 && !returning) {
      backJumps++;
      returning = true;
    }
    if (engine.pos >= peak) returning = false;
    peak = returning ? peak : Math.max(peak, engine.pos);
    if (!returning) peak = engine.pos;
    if (Math.abs(engine.pos - lastPos) > 0.05) {
      lastPos = engine.pos;
      lastMove = t;
    }
    if (t < speakEnd && t > 3) longestStill = Math.max(longestStill, t - lastMove);
  }
  return { pos: engine.pos, total: words.length, longestStill, backJumps };
}

describe('long continuous takes', () => {
  it('a five-minute take with a third of the words misheard keeps moving to the end', () => {
    const r = longTake();
    expect(r.total).toBeGreaterThan(650);
    expect(r.pos).toBeGreaterThan(r.total - 6); // reached the end with the speaker
    expect(r.longestStill).toBeLessThan(5); // never stuck while the speaker kept talking
    expect(r.backJumps).toBeLessThanOrEqual(2);
  });

  it('half the words misheard: still never stuck for long', () => {
    const r = longTake({ misheard: 0.5, seed: 11 });
    expect(r.pos).toBeGreaterThan(r.total - 10);
    expect(r.longestStill).toBeLessThan(7);
  });

  it('the speech engine stalls three times for six seconds: it catches up every time', () => {
    const r = longTake({ misheard: 0.2, stalls: [[40, 46], [120, 126], [220, 226]] });
    expect(r.pos).toBeGreaterThan(r.total - 6);
    expect(r.longestStill).toBeLessThan(8);
  });
});

/* A pretend phone speech engine, to test restarts the way iPhone and Android behave. */
class FakeRecognition {
  static made = [];
  static failStart = 0;
  constructor() {
    FakeRecognition.made.push(this);
  }
  start() {
    if (FakeRecognition.failStart > 0) {
      FakeRecognition.failStart--;
      throw new Error('InvalidStateError');
    }
    this.on = true;
    setTimeout(() => this.onstart?.(), 10);
  }
  abort() {
    if (!this.on) return;
    this.on = false;
    setTimeout(() => this.onend?.(), 10);
  }
  say(text, isFinal = false) {
    const r = [{ transcript: text }];
    r.isFinal = isFinal;
    this.onresult?.({ results: [r] });
  }
  fail(error) {
    this.onerror?.({ error });
    this.on = false;
    setTimeout(() => this.onend?.(), 10);
  }
}

describe('one hour', () => {
  it('a full hour of continuous speech, a quarter misheard, the engine stalling every five minutes: it keeps going to the end', () => {
    const stalls = Array.from({ length: 11 }, (_, i) => [300 * (i + 1), 300 * (i + 1) + 6]);
    const r = longTake({ misheard: 0.25, stalls, paras: 380, seed: 3 });
    expect(r.total).toBeGreaterThan(8000); // about an hour at 140 words a minute
    expect(r.pos).toBeGreaterThan(r.total - 6);
    expect(r.longestStill).toBeLessThan(8);
    expect(r.backJumps).toBeLessThanOrEqual(6);
  }, 120000);
});

describe('the phone speech engine never gives up in a take', () => {
  afterEach(() => {
    vi.useRealTimers();
    delete globalThis.webkitSpeechRecognition;
    FakeRecognition.made = [];
    FakeRecognition.failStart = 0;
  });

  function listen() {
    vi.useFakeTimers();
    globalThis.webkitSpeechRecognition = FakeRecognition;
    const heard = [];
    const fatal = [];
    const l = new SpeechListener({ lang: 'en-IN', onText: (t) => heard.push(t), onFatal: (m) => fatal.push(m) });
    l.start();
    vi.advanceTimersByTime(50);
    return { l, heard, fatal, rec: () => FakeRecognition.made.at(-1) };
  }

  it('after words were heard, "not-allowed" and "audio-capture" (long takes on iPhone and Android) only restart it', () => {
    const { l, heard, fatal, rec } = listen();
    rec().say('good morning');
    for (const error of ['not-allowed', 'audio-capture', 'service-not-allowed', 'network', 'not-allowed']) {
      rec().fail(error);
      vi.advanceTimersByTime(5000);
    }
    rec().say('everyone');
    expect(fatal).toEqual([]);
    expect(l.active).toBe(true);
    expect(FakeRecognition.made.length).toBeGreaterThanOrEqual(6);
    expect(heard.at(-1)).toMatch(/everyone/);
    l.stop();
  });

  it('a blocked microphone before any word is still reported once, plainly', () => {
    const { l, fatal, rec } = listen();
    rec().fail('not-allowed');
    vi.advanceTimersByTime(100);
    expect(fatal).toHaveLength(1);
    expect(l.active).toBe(false);
  });

  it('an engine that refuses to start is replaced', () => {
    FakeRecognition.failStart = 2;
    const { l, rec } = listen();
    vi.advanceTimersByTime(8000);
    expect(rec().on).toBe(true);
    l.stop();
  });

  it('an engine that ends after every sentence (Android) restarts at once, again and again', () => {
    const { l, rec } = listen();
    for (let i = 0; i < 200; i++) {
      rec().say(`sentence ${i}`, true);
      rec().fail('no-speech');
      vi.advanceTimersByTime(400);
    }
    expect(FakeRecognition.made.length).toBeGreaterThan(200);
    expect(rec().on).toBe(true);
    l.stop();
  });

  it('Android repeating the sentence in each result does not double the words', () => {
    const { l, heard } = listen();
    const r = FakeRecognition.made.at(-1);
    const a = [{ transcript: 'hello' }];
    const b = [{ transcript: 'hello world' }];
    const c = [{ transcript: 'hello world again' }];
    r.onresult({ results: [a, b, c] });
    expect(heard.at(-1)).toBe('hello world again');
    l.stop();
  });
});
