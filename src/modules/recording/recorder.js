// Records a stream to disk in one-second chunks and logs what the prompter showed.
import { appendChunk, beginTake, deleteRecording, finishTake, saveTakeProgress } from '../storage/repo.js';
import { storageEstimate } from '../storage/db.js';

const TYPES = [
  'video/mp4;codecs=avc1.640033,mp4a.40.2',
  'video/mp4;codecs=avc1.42E01F,mp4a.40.2',
  'video/mp4;codecs=avc1.640033,opus', // exporting turns Opus sound into AAC
  'video/mp4;codecs=avc1.42E01F,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4', // codec unknown, so last
];

export const recordingType = () => TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '';

const LOW_SPACE = 150 * 1024 * 1024;

export class TakeRecorder {
  constructor({ stream, bitrate, meta, onWarning, onFailure }) {
    Object.assign(this, { stream, bitrate, meta, onWarning, onFailure });
    this.memory = new Map();
    this.samples = []; // [time, position, spoken, visible]
    this.looks = [];
    this.speech = []; // [time, position, 1 = started speaking | 0 = went quiet], for the feedback after the take
    this.voiced = false;
    this.quietSince = 0;
    this.floor = 0.01; // the room's quiet level, set by calibration
    this.noise = { quiet: 0, quietN: 0, bursts: [] }; // disturbances: noise in the pauses, sudden loud sounds
    // For the Frame9 score, every half second: [time, position, voice level, body movement, face movement, share of time speaking]
    this.metrics = [];
    this.win = { t: 0, lv: 0, v: 0, n: 0, m: 0, f: 0, k: 0 };
    this.elapsed = 0;
    this.resumedAt = null;
    this.n = 0;
    this.writing = Promise.resolve();
  }

  async start() {
    const mimeType = recordingType();
    const options = { videoBitsPerSecond: this.bitrate, audioBitsPerSecond: 128000, ...(mimeType && { mimeType }) };
    this.recorder = new MediaRecorder(this.stream, options);
    this.take = await beginTake({ ...this.meta, mime: this.recorder.mimeType || mimeType || 'video/webm' });
    this.recorder.ondataavailable = (e) => e.data.size && this.#store(e.data);
    this.recorder.onerror = (e) => this.onFailure?.(e.error || new Error('The recorder stopped.'));
    // Unplugging the camera, or another app taking it, ends the recorder on its own.
    this.recorder.onstop = () => !this.stopping && this.onFailure?.(new Error('The camera disconnected.'));
    const started = new Promise((ok) => (this.recorder.onstart = ok));
    this.recorder.start(1000);
    await Promise.race([started, new Promise((ok) => setTimeout(ok, 1500))]);
    this.resumedAt = performance.now();
    // Tells other tabs that this take is live, so they do not offer to recover it.
    navigator.locks?.request(`take:${this.take.id}`, () => new Promise((ok) => (this.release = ok)));
    return this.take;
  }

  #store(blob) {
    const n = this.n++;
    const id = this.take.id;
    this.writing = this.writing.then(async () => {
      try {
        await appendChunk(id, n, blob);
        // A safety copy of the timeline for crash recovery: every 5 s at first, less often as a long take grows.
        const every = this.samples.length < 6000 ? 5 : this.samples.length < 20000 ? 15 : 30;
        if (n % every === every - 1) await saveTakeProgress(id, { duration: this.time, timeline: { ...this.timeline(), samples: simplify(this.samples) } });
        if (n % 20 === 19 && (await storageEstimate()).free < LOW_SPACE) this.#warn('Storage is almost full. Stop soon and download this take.');
      } catch {
        this.memory.set(n, blob);
        this.#warn('This device is out of storage. The take is being held in memory, so stop soon and download it.');
      }
    });
  }

  #warn(message) {
    if (this.warned === message) return;
    this.warned = message;
    this.onWarning?.(message);
  }

  /** Seconds of video recorded, not counting pauses. */
  get time() {
    return (this.elapsed + (this.resumedAt === null ? 0 : performance.now() - this.resumedAt)) / 1000;
  }

  get paused() {
    return this.recorder?.state === 'paused';
  }

  pause() {
    if (this.recorder.state !== 'recording') return;
    this.recorder.pause();
    this.elapsed += performance.now() - this.resumedAt;
    this.resumedAt = null;
  }

  resume() {
    if (this.recorder.state !== 'paused') return;
    this.recorder.resume();
    this.resumedAt = performance.now();
  }

  /** Called every frame; keeps about ten samples a second. `level` is the microphone's loudness (RMS). */
  log(pos, spoken, visible, look, level) {
    if (this.resumedAt === null) return;
    const t = this.time;
    if (level !== undefined) {
      this.#hear(t, pos, level);
      this.win.n++;
      if (this.voiced) {
        this.win.v++;
        this.win.lv += level;
      }
    }
    if (t - this.win.t >= 0.5) this.#measure(t, pos);
    if (this.lastLook !== look) {
      this.lastLook = look;
      this.looks.push({ t, look });
    }
    const last = this.samples[this.samples.length - 1];
    if (last && t - last[0] < 0.1 && last[3] === +visible) return;
    this.samples.push([+t.toFixed(3), +pos.toFixed(3), spoken, +visible]);
  }

  /** Movement in the camera picture (0 to 1), from the studio about four times a second. */
  see(body, face) {
    if (this.resumedAt === null) return;
    this.win.m += body;
    this.win.f += face;
    this.win.k++;
  }

  #measure(t, pos) {
    const w = this.win;
    const r4 = (x) => Math.round(x * 1e4) / 1e4;
    this.metrics.push([+t.toFixed(1), +pos.toFixed(1), w.v ? r4(w.lv / w.v) : 0, w.k ? r4(w.m / w.k) : -1, w.k ? r4(w.f / w.k) : -1, w.n ? +(w.v / w.n).toFixed(2) : -1]);
    this.win = { t, lv: 0, v: 0, n: 0, m: 0, f: 0, k: 0 };
  }

  /** Marks when you start and stop speaking, with a little patience so breaths don't count as stops. */
  #hear(t, pos, level) {
    const on = Math.max(0.035, this.floor * 3);
    // A sudden very loud sound (a door, a horn, a drop): noted once every few seconds.
    // Measured against how loud your own voice usually is, so a strong voice is never called noise,
    // and not in the first two seconds, while the microphone settles.
    if (this.voiced) this.voice = this.voice ? this.voice * 0.98 + level * 0.02 : level;
    const loud = Math.max(0.45, this.floor * 14, (this.voice || 0) * 3);
    if (t > 2 && level > loud && (!this.noise.bursts.length || t - this.noise.bursts.at(-1) > 4)) this.noise.bursts.push(+t.toFixed(1));
    if (!this.voiced && level <= on) {
      this.noise.quiet += level;
      this.noise.quietN++;
    }
    if (level > on) {
      this.quietSince = 0;
      if (!this.voiced) {
        this.voiced = true;
        this.speech.push([+t.toFixed(2), +pos.toFixed(2), 1]);
      }
    } else if (this.voiced && level < on * 0.6) {
      this.quietSince ||= t;
      if (t - this.quietSince > 0.3) {
        this.voiced = false;
        this.speech.push([+this.quietSince.toFixed(2), +pos.toFixed(2), 0]);
      }
    }
  }

  timeline() {
    return { samples: this.samples, looks: this.looks, speech: this.speech, noise: this.#noiseSummary(), metrics: this.metrics };
  }

  #noiseSummary() {
    const { quiet, quietN, bursts } = this.noise;
    return { floor: +this.floor.toFixed(4), quiet: quietN ? +(quiet / quietN).toFixed(4) : 0, bursts: bursts.slice(0, 20) };
  }

  /** Throws the take away (Retake or Delete): nothing is kept. */
  async discard() {
    this.stopping = true;
    if (this.recorder?.state && this.recorder.state !== 'inactive') {
      const stopped = new Promise((ok) => (this.recorder.onstop = ok));
      this.recorder.stop();
      await Promise.race([stopped, new Promise((ok) => setTimeout(ok, 1500))]);
    }
    this.resumedAt = null;
    await this.writing;
    this.release?.();
    if (this.take) await deleteRecording(this.take.id);
  }

  async stop() {
    const duration = this.time;
    this.stopping = true;
    if (this.recorder.state !== 'inactive') {
      const stopped = new Promise((ok) => (this.recorder.onstop = ok));
      this.recorder.stop();
      await stopped;
    }
    if (this.resumedAt !== null) this.elapsed += performance.now() - this.resumedAt;
    this.resumedAt = null;
    await this.writing;
    this.release?.();
    return finishTake(this.take.id, { duration, timeline: { samples: simplify(this.samples), looks: this.looks, speech: this.speech, noise: this.#noiseSummary(), metrics: this.metrics } }, this.memory);
  }
}

/** Drops samples that lie on a straight line between their neighbours, so steady scrolling costs almost nothing. */
export function simplify(samples, tolerance = 0.05) {
  if (samples.length < 3) return samples;
  const out = [samples[0]];
  let start = 0;
  for (let i = 2; i < samples.length; i++) {
    const a = samples[start];
    const c = samples[i];
    let straight = i - start < 100;
    for (let j = start + 1; straight && j < i; j++) {
      const b = samples[j];
      const expected = a[1] + ((c[1] - a[1]) * (b[0] - a[0])) / (c[0] - a[0] || 1);
      straight = Math.abs(expected - b[1]) <= tolerance && a[2] === b[2] && b[2] === c[2] && a[3] === b[3] && b[3] === c[3];
    }
    if (!straight) {
      start = i - 1;
      out.push(samples[start]);
    }
  }
  out.push(samples[samples.length - 1]);
  return out;
}

/** What the prompter showed at time t of a recording. */
export function timelineAt(timeline, t) {
  const samples = timeline?.samples || [];
  const looks = timeline?.looks || [];
  if (!samples.length) return null;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid][0] <= t) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[Math.min(lo + 1, samples.length - 1)];
  const span = b[0] - a[0];
  const k = span > 0 ? Math.min(1, Math.max(0, (t - a[0]) / span)) : 0;
  const jump = Math.abs(b[1] - a[1]) > 8; // a restart or a skip: don't slide across it
  let look = looks[0]?.look;
  for (const l of looks) if (l.t <= t + 0.001) look = l.look;
  return { pos: jump ? a[1] : a[1] + (b[1] - a[1]) * k, spoken: a[2], visible: Boolean(a[3]), look };
}
