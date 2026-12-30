/* Free on-device listening for AI Auto Sync: sherpa-onnx streaming speech recognition, run in
 * this Web Worker so the camera, the scrolling text and the recording never wait for it.
 * Nothing leaves the device. The engine and the model are downloaded once, then kept in the
 * browser's cache, so later takes start at once and work without a connection.
 *
 * Messages in:  load {engine, model, base}  |  sound {pcm (Int16 buffer), rate}  |  reset  |  forget
 * Messages out: progress {loaded, total}  |  ready  |  text {text, isFinal, lag}  |  error {message}
 */
'use strict';

const CACHE = 'prompter9-speech-v1';
let engine = null; // the WebAssembly engine
let recognizer = null;
let stream = null;
let loadedKey = '';
let fed = 0; // seconds of sound since the last reset
let lastText = '';

async function fetchKept(url, onBytes) {
  let cache = null;
  try {
    cache = await caches.open(CACHE);
    const kept = await cache.match(url);
    if (kept) {
      const bytes = new Uint8Array(await kept.arrayBuffer());
      onBytes(bytes.length, bytes.length);
      return bytes;
    }
  } catch {
    cache = null; // private windows can refuse the cache: download each time instead
  }
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`Could not download ${url.split('/').pop()} (${answer.status}).`);
  const total = Number(answer.headers.get('content-length')) || 0;
  const parts = [];
  let got = 0;
  const reader = answer.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onBytes(got, total);
  }
  const bytes = new Uint8Array(got);
  let at = 0;
  for (const p of parts) {
    bytes.set(p, at);
    at += p.length;
  }
  try {
    await cache?.put(url, new Response(bytes));
  } catch {
    /* not enough room to keep it: it is downloaded again next time */
  }
  return bytes;
}

function modelConfig(model, dir) {
  const f = model.files || {};
  const at = (name) => (name ? `${dir}/${name.split('/').pop()}` : '');
  const config = { tokens: at(f.tokens), numThreads: 1, provider: 'cpu', debug: 0 };
  if (model.type === 'transducer') config.transducer = { encoder: at(f.encoder), decoder: at(f.decoder), joiner: at(f.joiner) };
  else if (model.type === 'paraformer') config.paraformer = { encoder: at(f.encoder), decoder: at(f.decoder) };
  else if (model.type === 'zipformer2Ctc') config.zipformer2Ctc = { model: at(f.model) };
  else if (model.type === 'nemoCtc') config.nemoCtc = { model: at(f.model) };
  else throw new Error(`Unknown model type "${model.type}" in model.json.`);
  return config;
}

async function load({ engineBase, engineVersion, model, base }) {
  const key = `${base}|${model.version || ''}`;
  // Each address carries its version, so an updated engine or model is downloaded again.
  const v = (version) => (version ? `?v=${encodeURIComponent(version)}` : '');
  if (recognizer && key === loadedKey) return postMessage({ type: 'ready' });
  const names = Object.values(model.files || {}).filter(Boolean);
  const sizes = {};
  const progress = () => {
    const loaded = Object.values(sizes).reduce((a, s) => a + s[0], 0);
    const total = Object.values(sizes).reduce((a, s) => a + (s[1] || s[0]), 0);
    postMessage({ type: 'progress', loaded, total });
  };
  const track = (name) => (got, total) => {
    sizes[name] = [got, total];
    progress();
  };

  if (!engine) {
    importScripts(`${engineBase}/sherpa-engine.js${v(engineVersion)}`, `${engineBase}/sherpa-asr.js${v(engineVersion)}`);
    const wasmBinary = await fetchKept(`${engineBase}/sherpa-engine.wasm${v(engineVersion)}`, track('engine'));
    const holder = { wasmBinary, print: () => {}, printErr: () => {} };
    const made = self.Module(holder); // the engine sets itself up on `holder` straight away
    engine = holder.FS ? holder : await made;
    engine.FS.mkdir('/model');
  }
  const files = await Promise.all(names.map((name) => fetchKept(`${base}/${name}${v(model.version)}`, track(name))));
  if (recognizer) {
    stream?.free();
    recognizer.free();
    recognizer = null;
  }
  names.forEach((name, i) => engine.FS.writeFile(`/model/${name.split('/').pop()}`, files[i]));
  recognizer = self.createOnlineRecognizer(engine, {
    featConfig: { sampleRate: model.sampleRate || 16000, featureDim: model.featureDim || 80 },
    modelConfig: modelConfig(model, '/model'),
    decodingMethod: 'greedy_search',
    enableEndpoint: 1,
    rule1MinTrailingSilence: 2.4,
    rule2MinTrailingSilence: 0.8, // a short pause after words ends a phrase, so words are final sooner
    rule3MinUtteranceLength: 20,
  });
  // The model is now inside the engine; its downloaded copy can go.
  names.forEach((name) => {
    try {
      engine.FS.unlink(`/model/${name.split('/').pop()}`);
    } catch {
      /* kept */
    }
  });
  stream = recognizer.createStream();
  loadedKey = key;
  fed = 0;
  lastText = '';
  postMessage({ type: 'ready' });
}

function result() {
  const r = recognizer.getResult(stream);
  const text = (r.text || '').trim();
  const times = r.timestamps || [];
  const end = times.length ? (r.start_time || 0) + times[times.length - 1] : NaN;
  // How long ago the last word was said: the sound heard so far, minus where that word is.
  const lag = Number.isFinite(end) ? Math.max(0, Math.min(2, fed - end)) : undefined;
  return { text, lag };
}

function hear(pcm, rate) {
  if (!recognizer) return;
  const ints = new Int16Array(pcm);
  const samples = new Float32Array(ints.length);
  for (let i = 0; i < ints.length; i++) samples[i] = ints[i] / 32768;
  stream.acceptWaveform(rate, samples);
  fed += samples.length / rate;
  while (recognizer.isReady(stream)) recognizer.decode(stream);
  const { text, lag } = result();
  const ended = recognizer.isEndpoint(stream);
  if (text && (text !== lastText || ended)) {
    postMessage({ type: 'text', text, isFinal: ended, lag });
    lastText = text;
  }
  if (ended) reset();
}

function reset() {
  if (!recognizer) return;
  recognizer.reset(stream);
  fed = 0;
  lastText = '';
}

self.onmessage = async ({ data }) => {
  try {
    if (data.type === 'load') await load(data);
    else if (data.type === 'sound') hear(data.pcm, data.rate);
    else if (data.type === 'reset') reset();
    else if (data.type === 'forget') {
      stream?.free();
      recognizer?.free();
      recognizer = null;
      stream = null;
      loadedKey = '';
    }
  } catch (error) {
    postMessage({ type: 'error', message: error?.message || String(error) });
  }
};
