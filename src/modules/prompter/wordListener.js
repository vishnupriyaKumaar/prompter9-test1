// Hears your words from the sound the camera is already recording. A phone cannot run its own
// speech recognition while it records, so the sound goes to Deepgram, which sends back words.
// It has the same methods as SpeechListener in voice.js, so the studio can use either.
import { addWorklet, audioContext } from '../audio.js';

// Languages Deepgram's Nova-3 model hears. Close relatives stand in for some others.
const HEARS = new Set(['en', 'hi', 'ta', 'te', 'kn', 'ml', 'mr', 'bn', 'gu', 'pa', 'ur', 'or', 'as', 'es', 'fr', 'de', 'pt', 'ar']);
const STAND_IN = { ne: 'hi' };
/** The Deepgram language for a recogniser language such as ta-IN, or null when it has none. */
export function deepgramLanguage(lang) {
  if (/^en-/.test(lang)) return lang === 'en-US' || lang === 'en-GB' || lang === 'en-IN' ? lang : 'en';
  const base = lang.split('-')[0];
  const out = STAND_IN[base] || base;
  return HEARS.has(out) ? out : null;
}

/** True when the site has a Deepgram key set up. */
export async function wordsReady() {
  try {
    const answer = await fetch('/api/listen');
    return answer.ok && (await answer.json()).ready === true;
  } catch {
    return false;
  }
}

// Sends sound out of the audio thread in pieces of about a tenth of a second, at about 16 kHz.
const WORKLET_URL = `${import.meta.env.BASE_URL}take-sound.js`;

const MAX_WAITING = 40; // pieces kept while connecting, about four seconds
const MAX_WAIT_MS = 5000; // retries never stop while listening; they only slow down

export class WordListener {
  constructor({ stream, lang, onText, onFatal, onStatus }) {
    Object.assign(this, { stream, onText, onFatal, onStatus });
    this.lang = deepgramLanguage(lang) || 'en'; // ta-IN becomes ta
    this.waiting = [];
    this.said = [];
    this.sent = 0; // seconds of sound sent on this connection
    this.ignoreBefore = 0;
    this.tries = 0;
  }

  /** Seconds since Deepgram last sent back any words. */
  get quietFor() {
    return (performance.now() - (this.lastHeard ?? performance.now())) / 1000;
  }

  async start() {
    this.active = true;
    this.lastHeard = performance.now();
    try {
      await this.#openSound();
      await this.#connect();
    } catch (error) {
      this.#retry(error);
    }
  }

  async #openSound() {
    // The shared sound engine: on phones only a tap can switch it on, and the Record tap already has.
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
    node.port.onmessage = ({ data }) => this.#send(data);
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    // Phones can pause the sound engine mid-take (a call, Siri, an alarm, the screen dimming).
    // Wake it again so AI Auto Sync keeps following, however long the take.
    this.wake = () => this.active && ctx.state !== 'running' && ctx.state !== 'closed' && ctx.resume().catch(() => {});
    ctx.addEventListener('statechange', this.wake);
    document.addEventListener('visibilitychange', this.wake);
    this.wakeTimer = setInterval(this.wake, 3000);
    this.pieceAt = performance.now();
    // Health check for long takes. Sound that stops reaching us (phones can drop it after a while)
    // gets a fresh sound graph; a connection that stays open but answers nothing for eight seconds
    // (a stalled mobile network) gets a fresh connection.
    clearInterval(this.health);
    this.health = setInterval(() => {
      if (!this.active) return;
      const now = performance.now();
      if (now - this.pieceAt > 4000 && ctx.state === 'running') this.#rewire();
      if (this.socket?.readyState === WebSocket.OPEN && this.sent > 3 && now - (this.messageAt ?? now) > 8000) this.#reconnect();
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

  #reconnect() {
    const old = this.socket;
    this.socket = null;
    this.messageAt = performance.now();
    try {
      old?.close();
    } catch {
      /* already closed */
    }
    clearTimeout(this.timer);
    this.#connect().catch((e) => this.#retry(e));
  }

  #send(piece) {
    this.pieceAt = performance.now();
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(piece);
      this.sent += piece.byteLength / 2 / this.rate;
    } else {
      this.waiting.push(piece);
      if (this.waiting.length > MAX_WAITING) this.waiting.shift();
    }
  }

  async #connect() {
    const answer = await fetch('/api/listen', { method: 'POST' });
    if (!answer.ok) throw new Error((await answer.json().catch(() => ({}))).error || 'No access to word listening.');
    const { token } = await answer.json();
    if (!this.active) return;
    const options = new URLSearchParams({
      model: 'nova-3', language: this.lang, encoding: 'linear16', sample_rate: this.rate, channels: 1, interim_results: true, endpointing: 300,
    });
    const socket = new WebSocket(`wss://api.deepgram.com/v1/listen?${options}`, ['bearer', token]);
    this.socket = socket;
    socket.onopen = () => {
      this.tries = 0;
      clearInterval(this.alive);
      this.alive = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify({ type: 'KeepAlive' })), 8000);
      this.sent = 0;
      this.ignoreBefore = 0;
      this.said = [];
      this.waiting.splice(0).forEach((piece) => this.#send(piece));
      this.onStatus?.('listening');
    };
    socket.onmessage = ({ data }) => {
      this.messageAt = performance.now();
      this.#read(JSON.parse(data));
    };
    socket.onclose = (e) => this.socket === socket && this.#retry(new Error(`Connection closed (${e.code}).`));
  }

  #read(message) {
    if (message.type !== 'Results') return;
    this.tries = 0;
    const text = message.channel?.alternatives?.[0]?.transcript?.trim();
    if (!text || message.start < this.ignoreBefore) return;
    this.lastHeard = performance.now();
    this.results = (this.results || 0) + 1;
    // How long ago the last word was actually said: the sound sent so far, minus where that word ended.
    const words = message.channel?.alternatives?.[0]?.words;
    const end = words?.length ? words[words.length - 1].end : NaN;
    const lag = Number.isFinite(end) ? Math.max(0, Math.min(2, this.sent - end)) : undefined;
    this.onText?.([...this.said, text].join(' '), { isFinal: message.is_final, latest: text, lag });
    if (message.is_final) this.said = [...this.said, text].slice(-3);
  }

  #retry(error) {
    if (!this.active) return;
    console.warn(error);
    this.onStatus?.('off');
    clearInterval(this.alive);
    this.tries++;
    if (!this.ctx || /DEEPGRAM_API_KEY|refused the key|Not allowed/.test(error.message)) {
      this.stop();
      this.onFatal?.(error.message);
      return;
    }
    if (this.tries === 6) this.onFatal?.('Word listening lost its connection. It keeps trying in the background.', { soft: true });
    this.timer = setTimeout(() => this.active && this.#connect().catch((e) => this.#retry(e)), Math.min(MAX_WAIT_MS, 400 * this.tries));
  }

  /**
   * Forgets what was heard so far, after the reader moves to another place.
   * With `hard`, opens a fresh connection: for a connection that has stopped sending words back.
   */
  restart(hard = false) {
    this.lastHeard = performance.now();
    this.said = [];
    if (hard && this.active) {
      if (this.ctx?.state !== 'running') this.wake?.();
      this.#rewire();
      this.#reconnect();
      return;
    }
    this.ignoreBefore = this.sent;
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ type: 'Finalize' }));
  }

  stop() {
    this.active = false;
    clearTimeout(this.timer);
    clearInterval(this.wakeTimer);
    clearInterval(this.health);
    if (this.wake) {
      this.ctx?.removeEventListener('statechange', this.wake);
      document.removeEventListener('visibilitychange', this.wake);
    }
    clearInterval(this.alive);
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify({ type: 'CloseStream' }));
    this.socket?.close();
    // The sound engine is shared, so only this listener's parts are unplugged.
    this.source?.disconnect();
    this.node?.disconnect();
    if (this.node) this.node.port.onmessage = null;
  }
}
