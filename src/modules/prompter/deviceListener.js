// Free on-device listening (sherpa-onnx). Hears your words from the sound the camera is already
// recording, like word listening (Deepgram), but the words are worked out on this device: no
// account, no cost, no connection once the model is downloaded, and nothing leaves the device.
// It shares the camera's microphone, so it also works on phones while they record (iPhone too).
// The speech engine runs in a Web Worker (public/device-listen.js), so the text keeps scrolling
// smoothly. Same methods as WordListener and SpeechListener, so the studio can use any of them.
import { addWorklet, audioContext } from '../audio.js';

const BASE = import.meta.env.BASE_URL;
// Where the speech models live: public/speech-models on this site, or a file host such as a CDN.
const MODELS = (import.meta.env.VITE_SPEECH_MODELS_URL || `${BASE}speech-models`).replace(/\/$/, '');
const ENGINE = `${BASE}sherpa`.replace(/\/$/, '');
const WORKLET_URL = `${BASE}take-sound.js`;

/** The model folder for a recogniser language such as en-IN: its first part, en. */
export const deviceLanguage = (lang) => (lang || 'en').split('-')[0].toLowerCase();

/** True when this browser can run the on-device engine at all. */
export function deviceCapable() {
  const g = globalThis;
  if (!g.WebAssembly || !g.Worker || !g.AudioWorkletNode) return false;
  if (g.navigator?.deviceMemory && g.navigator.deviceMemory < 2) return false; // too little memory
  return true;
}

const described = new Map();
/** The model's description (model.json) for a language, or null when none is installed. */
export function deviceModel(lang) {
  const code = deviceLanguage(lang);
  if (!described.has(code)) {
    const base = `${MODELS}/${code}`;
    described.set(
      code,
      fetch(`${base}/model.json`, { cache: 'no-cache' })
        .then(async (answer) => {
          if (!answer.ok || !/json/.test(answer.headers.get('content-type') || '')) return null;
          const model = await answer.json();
          if (!model?.type || !model?.files) return null;
          const at = (model.url || base).replace(/\/$/, '');
          return { ...model, base: at, code };
        })
        .catch(() => null),
    );
  }
  return described.get(code);
}

/** True when on-device listening can hear this language here. */
export async function deviceReady(lang) {
  return deviceCapable() && Boolean(await deviceModel(lang));
}

// One worker for the whole app: the model stays loaded between takes, so each take starts at once.
let worker = null;
let loading = null;
let loadedFor = '';
const fans = new Set();
const progressFans = new Set();

function getWorker() {
  if (worker) return worker;
  worker = new Worker(`${BASE}device-listen.js`);
  worker.onmessage = ({ data }) => {
    if (data.type === 'progress') progressFans.forEach((f) => f(data));
    fans.forEach((f) => f(data));
  };
  worker.onerror = (e) => fans.forEach((f) => f({ type: 'error', message: e.message || 'The on-device speech engine stopped.' }));
  return worker;
}

/**
 * Downloads (the first time) and loads the model for a language, so a take starts without a wait.
 * `onProgress({loaded, total})` reports the download. Resolves when the engine is ready.
 */
export async function prepareDevice(lang, onProgress) {
  const model = await deviceModel(lang);
  if (!model) throw new Error('No on-device speech model is installed for this language.');
  if (onProgress) progressFans.add(onProgress);
  try {
    if (loadedFor === model.base && !loading) return; // already loaded
    if (!loading || loadedFor !== model.base) {
      loadedFor = model.base;
      const job = (async () => {
        const engineVersion = await fetch(`${ENGINE}/version.txt`, { cache: 'no-cache' })
          .then((a) => (a.ok ? a.text() : ''))
          .then((t) => (/^[\w.-]{1,20}\s*$/.test(t) ? t.trim() : ''))
          .catch(() => '');
        const w = getWorker();
        await new Promise((resolve, reject) => {
          const fan = (data) => {
            if (data.type === 'ready') {
              fans.delete(fan);
              resolve();
            } else if (data.type === 'error') {
              fans.delete(fan);
              reject(new Error(data.message));
            }
          };
          fans.add(fan);
          w.postMessage({ type: 'load', engineBase: ENGINE, engineVersion, model, base: model.base });
        });
      })();
      loading = job.then(
        () => {
          if (loading === watched) loading = null;
        },
        (error) => {
          if (loading === watched) {
            loading = null;
            loadedFor = '';
          }
          throw error;
        },
      );
      const watched = loading;
    }
    await loading;
  } finally {
    if (onProgress) progressFans.delete(onProgress);
  }
}

/** Removes the downloaded engine and models from this device (Settings). */
export async function forgetDevice() {
  worker?.terminate();
  worker = null;
  loadedFor = '';
  loading = null;
  try {
    await caches.delete('prompter9-speech-v1');
  } catch {
    /* nothing kept */
  }
}

export class DeviceListener {
  constructor({ stream, lang, onText, onFatal, onStatus }) {
    Object.assign(this, { stream, lang, onText, onFatal, onStatus });
    this.said = [];
  }

  /** Seconds since the engine last wrote down any words. */
  get quietFor() {
    if (this.active && !this.ready) return 0; // still loading the model: not deaf, just getting ready
    return (performance.now() - (this.lastHeard ?? performance.now())) / 1000;
  }

  async start() {
    this.active = true;
    this.lastHeard = performance.now();
    this.ready = false;
    this.fan = (data) => this.#message(data);
    fans.add(this.fan);
    try {
      await this.#openSound();
      this.onStatus?.('preparing'); // the model is loading (downloaded only the first time)
      await prepareDevice(this.lang);
      if (!this.active) return;
      this.ready = true;
      worker.postMessage({ type: 'reset' });
      this.lastHeard = performance.now();
      this.onStatus?.('listening');
    } catch (error) {
      if (!this.active) return;
      console.warn(error);
      this.stop();
      this.onFatal?.(`On-device listening could not start: ${error.message}`);
    }
  }

  async #openSound() {
    const ctx = audioContext();
    this.ctx = ctx;
    await addWorklet(WORKLET_URL);
    if (!this.active) return;
    this.rate = Math.round(ctx.sampleRate / Math.max(1, Math.round(ctx.sampleRate / 16000)));
    const node = new AudioWorkletNode(ctx, 'take-sound', { numberOfOutputs: 1 });
    this.source = ctx.createMediaStreamSource(new MediaStream(this.stream.getAudioTracks()));
    this.source.connect(node);
    this.mute = ctx.createGain();
    this.mute.gain.value = 0;
    node.connect(this.mute).connect(ctx.destination); // plays nothing; some browsers only run connected nodes
    this.node = node;
    node.port.onmessage = ({ data }) => {
      this.pieceAt = performance.now();
      if (this.ready && this.active) worker?.postMessage({ type: 'sound', pcm: data, rate: this.rate }, [data]);
    };
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    // Phones can pause the sound engine mid-take (a call, Siri, the screen dimming): wake it again.
    this.wake = () => this.active && ctx.state !== 'running' && ctx.state !== 'closed' && ctx.resume().catch(() => {});
    ctx.addEventListener('statechange', this.wake);
    document.addEventListener('visibilitychange', this.wake);
    this.wakeTimer = setInterval(this.wake, 3000);
    this.pieceAt = performance.now();
    // Sound that stops reaching us (phones can drop it in a long take) gets a fresh sound graph.
    this.health = setInterval(() => {
      if (this.active && performance.now() - this.pieceAt > 4000 && ctx.state === 'running') this.#rewire();
    }, 2000);
  }

  #rewire() {
    try {
      this.source?.disconnect();
      this.source = this.ctx.createMediaStreamSource(new MediaStream(this.stream.getAudioTracks().filter((t) => t.readyState === 'live')));
      this.source.connect(this.node);
      this.pieceAt = performance.now();
    } catch {
      /* no live microphone right now: tried again in two seconds */
    }
  }

  #message(data) {
    if (!this.active || !this.ready) return;
    if (data.type === 'error') {
      console.warn(data.message);
      this.stop();
      this.onFatal?.(`On-device listening stopped: ${data.message}`);
      return;
    }
    if (data.type !== 'text') return;
    const text = data.text.toLowerCase(); // the models write in capitals
    this.lastHeard = performance.now();
    this.results = (this.results || 0) + 1;
    this.onText?.([...this.said, text].join(' '), { isFinal: data.isFinal, latest: text, lag: data.lag });
    if (data.isFinal) this.said = [...this.said, text].slice(-3);
  }

  /**
   * Forgets what was heard so far, after the reader moves to another place.
   * With `hard`, also gives the sound a fresh path: for a microphone that went quiet.
   */
  restart(hard = false) {
    this.lastHeard = performance.now();
    this.said = [];
    worker?.postMessage({ type: 'reset' });
    if (hard && this.active) {
      if (this.ctx?.state !== 'running') this.wake?.();
      this.#rewire();
    }
  }

  stop() {
    this.active = false;
    this.ready = false;
    fans.delete(this.fan);
    clearInterval(this.wakeTimer);
    clearInterval(this.health);
    if (this.wake) {
      this.ctx?.removeEventListener('statechange', this.wake);
      document.removeEventListener('visibilitychange', this.wake);
    }
    // The sound engine is shared, so only this listener's parts are unplugged. The speech
    // engine stays loaded for the next take.
    this.source?.disconnect();
    this.node?.disconnect();
    if (this.node) this.node.port.onmessage = null;
  }
}
