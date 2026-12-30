import { existsSync, readFileSync } from 'node:fs';
import { posix } from 'node:path';
import vm from 'node:vm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deviceLanguage, deviceModel } from '../src/modules/prompter/deviceListener.js';

const ENGINE = 'public/sherpa';
const prepared = existsSync(`${ENGINE}/sherpa-engine.js`);

/** Runs the prepared engine the way a browser's Web Worker does: no Node.js, files in memory. */
function browserEngine() {
  const context = vm.createContext({
    WebAssembly, console, TextDecoder, TextEncoder, crypto: globalThis.crypto, performance, setTimeout, clearTimeout,
    WorkerGlobalScope: function WorkerGlobalScope() {}, location: { href: 'https://example.com/device-listen.js' },
    Float32Array, Int16Array, Uint8Array, Int32Array, Uint32Array, Float64Array, Int8Array, Uint16Array, BigInt64Array, BigUint64Array, ArrayBuffer, DataView,
  });
  context.self = context;
  vm.runInContext(readFileSync(`${ENGINE}/sherpa-engine.js`, 'utf8'), context);
  vm.runInContext(readFileSync(`${ENGINE}/sherpa-asr.js`, 'utf8'), context);
  const holder = { wasmBinary: readFileSync(`${ENGINE}/sherpa-engine.wasm`), print: () => {}, printErr: () => {} };
  context.Module(holder);
  return { engine: holder, context };
}

describe('free on-device listening', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('looks for a model by the language, not the region', () => {
    expect(deviceLanguage('en-IN')).toBe('en');
    expect(deviceLanguage('ta-IN')).toBe('ta');
    expect(deviceLanguage('')).toBe('en');
  });

  it('reads model.json, and treats a missing one (the page itself) as no model', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (url.includes('/en/')) return new Response(JSON.stringify({ type: 'transducer', files: { encoder: 'e.onnx', decoder: 'd.onnx', joiner: 'j.onnx', tokens: 'tokens.txt' } }), { headers: { 'content-type': 'application/json' } });
      return new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
    }));
    const en = await deviceModel('en-US');
    expect(en.type).toBe('transducer');
    expect(en.base).toMatch(/speech-models\/en$/);
    expect(await deviceModel('ta-IN')).toBeNull();
  });

  it.skipIf(!prepared)('prepares the engine for browsers and phones', () => {
    const glue = readFileSync(`${ENGINE}/sherpa-engine.js`, 'utf8');
    expect(glue).not.toContain('NODERAWFS is currently only supported');
    expect(glue).toContain('if(ENVIRONMENT_IS_NODE)for(var _key in NODERAWFS)');
    expect(glue).toContain('var nodePath=ENVIRONMENT_IS_NODE?require("path"):');
    const { engine } = browserEngine();
    expect(engine.HEAPU8.length).toBe(64 * 1024 * 1024); // starts at 64 MB, not 512 MB
  });

  it.skipIf(!prepared)('keeps files in memory in a browser, with paths like Node’s', () => {
    const { engine } = browserEngine();
    engine.FS.mkdir('/model');
    engine.FS.writeFile('/model/tokens.txt', new TextEncoder().encode('a 0\n'));
    expect(new TextDecoder().decode(engine.FS.readFile('/model/tokens.txt'))).toBe('a 0\n');
    const glue = readFileSync(`${ENGINE}/sherpa-engine.js`, 'utf8');
    const at = glue.indexOf(':(()=>{const norm');
    const paths = vm.runInNewContext(glue.slice(at + 1, glue.indexOf('})()', at) + 4));
    for (const [f, ...a] of [['normalize', '/a/b/../c/./d/'], ['dirname', '/model/x.onnx'], ['basename', '/a/b.txt'], ['join', '/model', 'a.onnx'], ['resolve', '/', 'model', 'a'], ['relative', '/a/b', '/a/c/d']]) {
      expect(paths[f](...a)).toBe(posix[f](...a));
    }
  });

  // A real streaming model, when one is on this computer (scripts/speech-models.mjs puts English in public/speech-models/en).
  const model = ['public/speech-models/en/model.json', '/tmp/zhmodel/model.int8.onnx'].find(existsSync);
  it.skipIf(!prepared || !model)('writes down speech as it streams in, in browser mode', () => {
    const { engine, context } = browserEngine();
    engine.FS.mkdir('/model');
    let config;
    if (model.endsWith('model.json')) {
      const m = JSON.parse(readFileSync(model, 'utf8'));
      for (const name of Object.values(m.files)) engine.FS.writeFile(`/model/${name}`, readFileSync(`public/speech-models/en/${name}`));
      const f = Object.fromEntries(Object.entries(m.files).map(([k, v]) => [k, `/model/${v}`]));
      config = m.type === 'transducer' ? { transducer: { encoder: f.encoder, decoder: f.decoder, joiner: f.joiner } } : { zipformer2Ctc: { model: f.model } };
      config.tokens = f.tokens;
    } else {
      engine.FS.writeFile('/model/model.onnx', readFileSync('/tmp/zhmodel/model.int8.onnx'));
      engine.FS.writeFile('/model/tokens.txt', readFileSync('/tmp/zhmodel/tokens.txt'));
      config = { zipformer2Ctc: { model: '/model/model.onnx' }, tokens: '/model/tokens.txt' };
    }
    const recognizer = context.createOnlineRecognizer(engine, { featConfig: { sampleRate: 16000, featureDim: 80 }, modelConfig: { ...config, numThreads: 1, provider: 'cpu', debug: 0 }, decodingMethod: 'greedy_search', enableEndpoint: 1 });
    const stream = recognizer.createStream();
    // Two seconds of a voice-like sound in pieces of a tenth of a second, as the microphone sends them.
    for (let p = 0; p < 20; p++) {
      const piece = new Float32Array(1600).map((_, i) => 0.2 * Math.sin((2 * Math.PI * 180 * (p * 1600 + i)) / 16000) * Math.sin((Math.PI * i) / 1600));
      stream.acceptWaveform(16000, piece);
      while (recognizer.isReady(stream)) recognizer.decode(stream);
    }
    const result = recognizer.getResult(stream);
    expect(typeof result.text).toBe('string');
    expect(Array.isArray(result.timestamps)).toBe(true);
    stream.free();
    recognizer.free();
  });
});
