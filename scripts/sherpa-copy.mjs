// Prepares the free on-device speech engine (sherpa-onnx, WebAssembly) for browsers.
// Runs by itself after `npm install` and before `npm run dev` / `npm run build`.
//
// The sherpa-onnx npm package is built for Node.js. Two small changes let the very same engine
// run inside a browser's Web Worker, on computers and phones alike:
//   1. its Node-only file access is switched on only when Node.js is really there, so the
//      browser uses the engine's own in-memory files instead;
//   2. it starts with 64 MB of memory instead of 512 MB and grows only as far as the model
//      needs, so phones (iPhone included) can open it.
// The result goes to public/sherpa/, which is made again on every install and never committed.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'sherpa');

let from;
try {
  from = dirname(createRequire(join(root, 'package.json')).resolve('sherpa-onnx/package.json'));
} catch {
  console.warn('[sherpa] sherpa-onnx is not installed yet; on-device listening is skipped for now.');
  process.exit(0);
}
const version = JSON.parse(readFileSync(join(from, 'package.json'), 'utf8')).version;
const stamp = join(out, 'version.txt');
if (existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === version) process.exit(0); // already prepared

mkdirSync(out, { recursive: true });

// 1. The engine's JavaScript.
let glue = readFileSync(join(from, 'sherpa-onnx-wasm-nodejs.js'), 'utf8');
// A small copy of Node's path helpers, for the browser.
const PATHS = `(()=>{const norm=(p)=>{const abs=p.startsWith('/');const out=[];for(const part of p.split('/')){if(!part||part==='.')continue;if(part==='..'){if(out.length&&out[out.length-1]!=='..')out.pop();else if(!abs)out.push('..');}else out.push(part);}let r=(abs?'/':'')+out.join('/');if(!r)r=abs?'/':'.';if(p.endsWith('/')&&r!=='/')r+='/';return r;};const P={isAbsolute:(p)=>p.startsWith('/'),normalize:norm,dirname:(p)=>{const q=p.replace(/\\/+$/,'');const i=q.lastIndexOf('/');return i<0?'.':i===0?'/':q.slice(0,i);},basename:(p)=>p.replace(/\\/+$/,'').split('/').pop(),join:(...a)=>norm(a.filter(Boolean).join('/')),resolve:(...a)=>{let r='';for(let i=a.length-1;i>=0&&!r.startsWith('/');i--)if(a[i])r=a[i]+(r?'/'+r:'');const n=norm(r||'/');return n.length>1?n.replace(/\\/+$/,''):n;},relative:(f,t)=>{f=P.resolve(f).split('/').filter(Boolean);t=P.resolve(t).split('/').filter(Boolean);let i=0;while(i<f.length&&i<t.length&&f[i]===t[i])i++;return [...f.slice(i).map(()=>'..'),...t.slice(i)].join('/');}};P.posix=P;return P;})()`;
const swaps = [
  ['var nodePath=require("path");', `var nodePath=ENVIRONMENT_IS_NODE?require("path"):${PATHS};`],
  ['if(!ENVIRONMENT_IS_NODE){throw new Error("NODERAWFS is currently only supported on Node.js environment.")}', ''],
  ['for(var _key in NODERAWFS){FS[_key]=_wrapNodeError(NODERAWFS[_key])}', 'if(ENVIRONMENT_IS_NODE)for(var _key in NODERAWFS){FS[_key]=_wrapNodeError(NODERAWFS[_key])}'],
];
for (const [before, after] of swaps) {
  if (!glue.includes(before)) throw new Error(`[sherpa] sherpa-onnx ${version} has changed; keep it at the version in package.json.`);
  glue = glue.replace(before, after);
}
writeFileSync(join(out, 'sherpa-engine.js'), `// sherpa-onnx ${version} (Apache-2.0), prepared for browsers by scripts/sherpa-copy.mjs\n${glue}`);

// 2. The engine itself, with a smaller starting memory.
const wasm = readFileSync(join(from, 'sherpa-onnx-wasm-nodejs.wasm'));
const leb = (at) => {
  let value = 0;
  let shift = 0;
  let i = at;
  for (;;) {
    const b = wasm[i++];
    value |= (b & 0x7f) << shift;
    shift += 7;
    if (b < 0x80) return [value, i];
  }
};
let at = 8;
let patched = false;
while (at < wasm.length) {
  const id = wasm[at++];
  const [size, body] = leb(at);
  if (id === 5) {
    const [, limits] = leb(body); // number of memories (one)
    const [initial, end] = leb(limits + 1);
    const START = 1024; // pages of 64 KB: 64 MB
    if (initial > START && end - (limits + 1) === 2) {
      wasm[limits + 1] = (START & 0x7f) | 0x80;
      wasm[limits + 2] = START >> 7;
    }
    patched = true;
    break;
  }
  at = body + size;
}
if (!patched) console.warn('[sherpa] Memory section not found; the engine keeps its usual starting memory.');
writeFileSync(join(out, 'sherpa-engine.wasm'), wasm);

// 3. The engine's speech-recognition helpers, used as they are.
copyFileSync(join(from, 'sherpa-onnx-asr.js'), join(out, 'sherpa-asr.js'));
writeFileSync(stamp, `${version}\n`);
console.log(`[sherpa] On-device speech engine ${version} prepared in public/sherpa/.`);
