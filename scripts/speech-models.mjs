// Gets a free speech model for on-device listening (sherpa-onnx) and puts it in
// public/speech-models/<language>/, with the model.json that Prompter9 reads.
//
//   npm run speech:models                 English, small and fast (best for phones)  ~ 25 MB
//   npm run speech:models -- en-large     English, larger and more accurate          ~ 70 MB
//   npm run speech:models -- --from <folder> [--lang en]
//                                          a model folder you downloaded and unpacked yourself
//
// On Vercel, set SPEECH_MODELS=en-small (or en-large) in the project's environment variables
// and the model is fetched during each build, so the big files never go into your code.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const RELEASES = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models';
const MODELS = {
  'en-small': { lang: 'en', name: 'sherpa-onnx-streaming-zipformer-en-20M-2023-02-17', note: 'English, small and fast' },
  'en-large': { lang: 'en', name: 'sherpa-onnx-streaming-zipformer-en-2023-06-26', note: 'English, larger and more accurate' },
};

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const building = args.includes('--build');

let wanted = args.find((a) => !a.startsWith('--') && a !== flag('--from') && a !== flag('--lang'));
if (building) {
  wanted = process.env.SPEECH_MODELS;
  if (!wanted) process.exit(0); // on-device listening uses no model from the build
}
wanted ||= 'en-small';

/** Every file under a folder. */
const walk = (dir) => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? walk(join(dir, n)) : [join(dir, n)]));

/** Picks the model's files: int8 copies where there are some (a quarter of the size), streaming chunk-16 first. */
function pick(files, part) {
  const of = files.filter((f) => basename(f).startsWith(part) && f.endsWith('.onnx'));
  const order = (f) => (/int8/.test(f) ? 0 : 2) + (/chunk-16/.test(f) || !/chunk/.test(f) ? 0 : 1);
  return of.sort((a, b) => order(a) - order(b) || a.length - b.length)[0];
}

function install(folder, lang, label) {
  const files = walk(folder);
  const tokens = files.find((f) => basename(f) === 'tokens.txt');
  if (!tokens) throw new Error(`No tokens.txt in ${folder}: is this a sherpa-onnx model folder?`);
  const encoder = pick(files, 'encoder');
  const decoder = files.filter((f) => basename(f).startsWith('decoder') && f.endsWith('.onnx')).sort((a, b) => Number(/int8/.test(a)) - Number(/int8/.test(b)) || a.length - b.length)[0];
  const joiner = pick(files, 'joiner');
  const single = pick(files, 'model') || pick(files, 'ctc');
  let type;
  let chosen;
  if (encoder && decoder && joiner) {
    type = 'transducer';
    chosen = { encoder, decoder, joiner, tokens };
  } else if (encoder && decoder) {
    type = 'paraformer';
    chosen = { encoder, decoder, tokens };
  } else if (single) {
    type = 'zipformer2Ctc';
    chosen = { model: single, tokens };
  } else throw new Error(`Could not tell the model type of ${folder}. It needs encoder/decoder/joiner .onnx files, or one model .onnx file, and tokens.txt.`);

  const out = join(root, 'public', 'speech-models', lang);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const names = {};
  for (const [part, file] of Object.entries(chosen)) {
    names[part] = basename(file);
    copyFileSync(file, join(out, names[part]));
  }
  const model = { name: label, type, files: names, sampleRate: 16000, featureDim: 80, version: new Date().toISOString().slice(0, 10) };
  writeFileSync(join(out, 'model.json'), `${JSON.stringify(model, null, 2)}\n`);
  const size = Object.keys(names).reduce((a, p) => a + statSync(join(out, names[p])).size, 0);
  console.log(`[speech] ${label} (${type}) is ready in public/speech-models/${lang}/ (${(size / 1048576).toFixed(1)} MB).`);
}

async function main() {
  const from = flag('--from');
  if (from) return install(from, flag('--lang') || 'en', basename(from));

  const model = MODELS[wanted];
  if (!model) throw new Error(`Unknown model "${wanted}". Choose ${Object.keys(MODELS).join(' or ')}, or use --from <folder>.`);
  const done = join(root, 'public', 'speech-models', model.lang, 'model.json');
  if (building && existsSync(done)) return console.log(`[speech] public/speech-models/${model.lang}/ is already there.`);

  const work = mkdtempSync(join(tmpdir(), 'p9-speech-'));
  try {
    const archive = join(work, `${model.name}.tar.bz2`);
    console.log(`[speech] Downloading ${model.note} (${model.name})…`);
    const answer = await fetch(`${RELEASES}/${model.name}.tar.bz2`);
    if (!answer.ok) throw new Error(`Download failed (${answer.status}). Download it in a browser from ${RELEASES}/${model.name}.tar.bz2, unpack it, then run: npm run speech:models -- --from <unpacked folder>`);
    writeFileSync(archive, Buffer.from(await answer.arrayBuffer()));
    console.log('[speech] Unpacking…');
    execFileSync('tar', ['-xjf', archive, '-C', work], { stdio: 'inherit' });
    install(join(work, model.name), model.lang, model.name);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(`[speech] ${error.message}`);
  // A build still finishes without the model: AI Auto Sync then uses Deepgram or the browser.
  process.exit(building ? 0 : 1);
});
