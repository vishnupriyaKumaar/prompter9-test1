#!/usr/bin/env node
// Builds public/speech-models/english/: the free on-device speech engine (sherpa-onnx, WebAssembly)
// and its small English model, ready for the browser.
//
//   node scripts/pack-speech-model.mjs <sherpa-onnx-wasm-simd-...-en-asr-zipformer folder> <model folder>
//
// The two folders come from sherpa-onnx's GitHub releases (Apache-2.0):
//   https://github.com/k2-fsa/sherpa-onnx/releases/download/v1.12.36/sherpa-onnx-wasm-simd-v1.12.36-en-asr-zipformer.tar.bz2
//   https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17.tar.bz2
//
// The release's engine carries a 190 MB model inside it. This swaps that for the 20M model's
// smaller int8 files (about 45 MB), so phones download a quarter as much.
import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [engineDir, modelDir, outDir = 'public/speech-models/english'] = process.argv.slice(2);
if (!engineDir || !modelDir) {
  console.error('Usage: node scripts/pack-speech-model.mjs <engine folder> <model folder> [out folder]');
  process.exit(1);
}

const pick = (re) => {
  const name = readdirSync(modelDir).find((f) => re.test(f));
  if (!name) throw new Error(`No file like ${re} in ${modelDir}`);
  return join(modelDir, name);
};
// The names the engine looks for, and the model's files for them.
const files = [
  ['/encoder.onnx', pick(/^encoder.*\.int8\.onnx$/)],
  ['/decoder.onnx', pick(/^decoder.*(?<!int8)\.onnx$/)], // the full decoder: the int8 one loses words
  ['/joiner.onnx', pick(/^joiner.*\.int8\.onnx$/)],
  ['/tokens.txt', join(modelDir, 'tokens.txt')],
];

mkdirSync(outDir, { recursive: true });
let start = 0;
const parts = [];
const index = [];
for (const [filename, path] of files) {
  const bytes = readFileSync(path);
  parts.push(bytes);
  index.push({ filename, start, end: start + bytes.length });
  start += bytes.length;
}
const data = Buffer.concat(parts);
writeFileSync(join(outDir, 'model.data'), data);

// Point the engine's file list at the new model.
const glueName = 'sherpa-onnx-wasm-main-asr.js';
const glue = readFileSync(join(engineDir, glueName), 'utf8');
const listed = /loadPackage\(\{"files":\[.*?\],"remote_package_size":\d+\}\)/;
if (!listed.test(glue)) throw new Error('This engine build has an unexpected file list. Use the release named above.');
writeFileSync(join(outDir, glueName), glue.replace(listed, `loadPackage(${JSON.stringify({ files: index, remote_package_size: data.length })})`));
copyFileSync(join(engineDir, 'sherpa-onnx-asr.js'), join(outDir, 'sherpa-onnx-asr.js'));
copyFileSync(join(engineDir, 'sherpa-onnx-wasm-main-asr.wasm'), join(outDir, 'sherpa-onnx-wasm-main-asr.wasm'));

const wasm = readFileSync(join(outDir, 'sherpa-onnx-wasm-main-asr.wasm'));
const hash = (b) => createHash('sha256').update(b).digest('hex').slice(0, 16);
const about = {
  name: 'sherpa-onnx streaming zipformer, English 20M (int8)',
  language: 'en',
  // Changes whenever the files change, so phones fetch the new ones and drop the old.
  version: `${hash(data)}-${hash(wasm)}`,
  model: { file: 'model.data', bytes: data.length },
  engine: { file: 'sherpa-onnx-wasm-main-asr.wasm', bytes: wasm.length },
  license: 'Apache-2.0 (sherpa-onnx, icefall)',
};
writeFileSync(join(outDir, 'model.json'), `${JSON.stringify(about, null, 2)}\n`);
console.log(`Packed ${(data.length / 1e6).toFixed(1)} MB model + ${(wasm.length / 1e6).toFixed(1)} MB engine into ${outDir} (version ${about.version}).`);
