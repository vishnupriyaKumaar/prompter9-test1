import { expect, it, vi } from 'vitest';
import { SpeechListener } from '../src/modules/prompter/voice.js';

it('keeps listening through any number of dropped connections, with no time limit', () => {
  vi.useFakeTimers();
  const made = [];
  globalThis.SpeechRecognition = class {
    constructor() { made.push(this); }
    start() { this.onstart?.(); }
    abort() { this.onend?.(); }
  };
  const onFatal = vi.fn();
  const l = new SpeechListener({ lang: 'te-IN', onFatal, onText() {}, onStatus() {} });
  l.start();
  for (let i = 0; i < 40; i++) {
    const r = made.at(-1);
    r.onerror({ error: 'network' });
    r.onend();
    vi.advanceTimersByTime(6000); // waits at most five seconds between tries
  }
  vi.advanceTimersByTime(3 * 60 * 60 * 1000); // three hours later
  expect(onFatal).not.toHaveBeenCalled();
  expect(l.active).toBe(true);
  expect(made.length).toBe(41);
  l.stop();
  vi.useRealTimers();
});
