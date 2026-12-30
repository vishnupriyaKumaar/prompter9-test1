// One sound engine for the whole app. iPhone (and Android after a page reload) only let sound
// start during a tap, so the first tap anywhere switches it on, and every later tap switches it
// back on if the phone paused it (a call, Siri, the screen locking).
const Ctor = () => globalThis.AudioContext || globalThis.webkitAudioContext;
let ctx = null;
const worklets = new Map();

/** The shared audio context. It may be paused until the person taps. */
export function audioContext() {
  if (!ctx || ctx.state === 'closed') ctx = new (Ctor())();
  return ctx;
}

/** Tries to start sound. Works during a tap; outside one, phones may refuse until the next tap. */
export function wakeAudio() {
  const c = audioContext();
  if (c.state !== 'running') c.resume().catch(() => {});
  return c;
}

export const audioOn = () => ctx?.state === 'running';

/** Loads an AudioWorklet module once per context. */
export function addWorklet(url) {
  const c = audioContext();
  const key = `${url}`;
  if (!worklets.has(key) || worklets.get(key).ctx !== c) worklets.set(key, { ctx: c, ready: c.audioWorklet.addModule(url) });
  return worklets.get(key).ready;
}

if (typeof document !== 'undefined' && Ctor()) {
  const tap = () => {
    if (!ctx || ctx.state !== 'running') wakeAudio();
  };
  for (const type of ['pointerdown', 'touchend', 'click', 'keydown']) document.addEventListener(type, tap, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && ctx && ctx.state !== 'running' && ctx.resume().catch(() => {}));
}
