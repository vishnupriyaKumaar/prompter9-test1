// The Whisper half of Prompter9's hybrid speech engine. Live scrolling stays with Deepgram and the
// phone's own speech recognition, which answer in a fraction of a second. After each take, the
// take's sound goes to your Whisper speech service (speech-service/, on its own server), which
// writes down every word exactly, with its time. Feedback and Frame9 are then worked out from
// what was really said.

let readiness = null;

/** True when this site has a Whisper speech service set up (asked once per visit). */
export function whisperReady() {
  readiness ??= fetch('/api/whisper', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : { ready: false }))
    .then((j) => Boolean(j.ready), () => false);
  return readiness;
}

async function pass() {
  const r = await fetch('/api/whisper', { method: 'POST', cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Whisper could not be reached.');
  return j; // { url, token }
}

/**
 * The take's sound alone, small: one channel at 16 kHz in Opus (about 11 MB an hour), which is all
 * Whisper listens to anyway. Falls back to the whole recording where the browser cannot convert.
 */
export async function soundOf(blob) {
  try {
    const mb = await import('mediabunny');
    const input = new mb.Input({ source: new mb.BlobSource(blob), formats: mb.ALL_FORMATS });
    if (!(await input.getPrimaryAudioTrack())) throw new Error('This take has no sound.');
    if (!(await mb.canEncodeAudio('opus'))) throw new Error('no opus');
    const target = new mb.BufferTarget();
    const output = new mb.Output({ format: new mb.WebMOutputFormat(), target });
    const conversion = await mb.Conversion.init({
      input,
      output,
      video: { discard: true },
      audio: { codec: 'opus', numberOfChannels: 1, sampleRate: 16000, bitrate: 24000 },
      showWarnings: false,
    });
    if (!conversion.isValid) throw new Error('invalid');
    await conversion.execute();
    input.dispose?.();
    return new Blob([target.buffer], { type: 'audio/webm' });
  } catch (error) {
    if (/no sound/.test(error.message)) throw error;
    return blob;
  }
}

const wait = (ms, signal) =>
  new Promise((ok, no) => {
    const t = setTimeout(ok, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      no(Object.assign(new Error('Stopped.'), { cancelled: true }));
    });
  });

/** Turns a network refusal by the browser into something a person can act on. */
function reachError(url, error) {
  if (error?.name === 'TypeError') {
    const host = (() => {
      try {
        return new URL(url).origin;
      } catch {
        return url;
      }
    })();
    return new Error(`The speech service at ${host} could not be reached. Check it is running, that ALLOWED_ORIGINS on it includes this site, and that vercel.json allows it (add ${host} to connect-src).`);
  }
  return error;
}

/**
 * Sends a take's sound to Whisper and waits for the exact words.
 * @param blob the recording
 * @param language a code such as "en-IN" or "ta-IN"
 * @param prompt the start of the script, so Whisper spells names and terms the script's way
 * @param onStatus called with "preparing" | "uploading" | "waiting" | "working"
 * @returns { lang, words: [[text, start, end, confidence], …], at }
 */
export async function checkTake({ blob, language, prompt, onStatus, signal, interval = 2500 }) {
  onStatus?.('preparing');
  const sound = await soundOf(blob);
  let { url, token } = await pass();
  let issued = Date.now();
  const form = new FormData();
  form.append('audio', sound, sound.type.includes('mp4') ? 'take.mp4' : 'take.webm');
  if (language) form.append('language', language.split('-')[0]);
  if (prompt) form.append('prompt', prompt.slice(0, 800));
  onStatus?.('uploading');
  let start;
  try {
    start = await fetch(`${url}/jobs`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form, signal });
  } catch (error) {
    throw reachError(url, error);
  }
  const made = await start.json().catch(() => ({}));
  if (!start.ok) throw new Error(made.detail || `The speech service said no (${start.status}).`);

  for (;;) {
    await wait(interval, signal);
    // A pass lasts ten minutes; long takes get a fresh one on the way.
    if (Date.now() - issued > 8 * 60 * 1000) {
      ({ url, token } = await pass());
      issued = Date.now();
    }
    let r;
    try {
      r = await fetch(`${url}/jobs/${made.id}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal });
    } catch (error) {
      if (signal?.aborted) throw error;
      continue; // a dropped connection: ask again next time round
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.detail || `The speech service said no (${r.status}).`);
    if (j.status === 'done') {
      const words = (j.result.words || []).map((w) => [w.word, round(w.start), round(w.end), round(w.confidence ?? 1)]);
      return { lang: j.result.language, words, at: Date.now() };
    }
    if (j.status === 'failed') throw new Error(j.error || 'Whisper could not read this take.');
    onStatus?.(j.status === 'working' ? 'working' : 'waiting');
  }
}

const round = (x) => Math.round(Number(x) * 100) / 100;
