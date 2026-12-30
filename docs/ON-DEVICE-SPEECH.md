# Free on-device listening (sherpa-onnx)

AI Auto Sync can now turn your speech into words **on the phone or computer itself**, with the
free, open-source [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) speech engine
(Apache-2.0). It is the plan from the ChatGPT chart, fitted into Prompter9:

```
Prompter9 microphone (the camera's own microphone, shared with the recording)
        ↓
sherpa-onnx streaming recognition  ← runs in a Web Worker, on the device, free
        ↓   partial and final words, each with its time
Prompter9 script matching (VoiceFollower: the same matching as before)
        ↓
Automatic scrolling, line by line, with recovery for missed words
        ↓
After the take: Whisper rechecks every word (docs/WHISPER.md), as before
```

## Why it helps

- **Free.** No account and no cost per minute, unlike Deepgram.
- **Every device.** It listens to the camera's own microphone, so it is built to work on iPhone
  and Android while they record (the phone's built-in speech engine cannot do that on iPhone),
  and on Windows, Mac and Linux in Chrome, Edge, Safari and Firefox. Test it on your own phones
  before relying on it.
- **Private and offline.** Your voice never leaves the device. After the first download the
  model is kept in the browser, so AI Auto Sync works without the internet.
- **Downloaded once.** The first time, the engine (about 16 MB) and the model (about 25 MB for
  the small English one) are downloaded; after that they come from the browser's cache.
- **Light.** The engine runs in its own thread, starts with 64 MB of memory (not the 512 MB the
  npm build asks for), and is loaded once and kept between takes.

## Which engine AI Auto Sync uses

Settings > **Free on-device listening** > *Which listening comes first*:

| Choice | Order |
|---|---|
| **Deepgram first** (default) | Deepgram, then this device, then the browser's own recognition |
| **This device first** | This device, then Deepgram, then the browser's own recognition |
| **Off** | Deepgram, then the browser's own recognition (as in 3.5) |

If one engine stops hearing words while you keep talking, AI Auto Sync moves to the next one by
itself, in the middle of the take. *Get it ready now* downloads the model ahead of time (best on
Wi-Fi); otherwise it downloads the first time you choose AI Auto Sync.

## 1. The engine (nothing to do)

`npm install` puts the sherpa-onnx engine in `public/sherpa/` by itself
(`scripts/sherpa-copy.mjs`, which also runs before `npm run dev` and `npm run build`). The
package is pinned to sherpa-onnx 2.0.4: keep that version, because the script makes two small,
checked changes to it so it runs in browsers. `public/sherpa/` is made fresh on every install and
is not saved in Git.

## 2. The model (one command)

A model is the part that knows a language. Put one in `public/speech-models/<language>/`:

```bash
npm run speech:models              # English, small and fast, best for phones (about 25 MB)
npm run speech:models -- en-large  # English, larger and more accurate (about 70 MB)
```

The script downloads the model from the sherpa-onnx releases on GitHub, unpacks it, keeps only
the files needed (8-bit versions, a quarter of the size) and writes `model.json`.

If the download is blocked on your network, download the `.tar.bz2` from
<https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models> in a browser, unpack it, then:

```bash
npm run speech:models -- --from "C:\Downloads\sherpa-onnx-streaming-zipformer-en-20M-2023-02-17" --lang en
```

Run `npm run dev`, open Settings > Free on-device listening, and press *Get it ready now*.

### On Vercel

Either commit `public/speech-models/` (the small English model is about 25 MB), or keep the big
files out of Git and let Vercel fetch the model on every build: in the Vercel project, open
*Settings > Environment Variables* and add

```
SPEECH_MODELS = en-small      (or en-large)
```

This is not a secret. If the download fails during a build, the build still finishes, and AI
Auto Sync uses Deepgram or the browser's own recognition.

To serve models from another host (a CDN), set `VITE_SPEECH_MODELS_URL` to the folder that holds
`en/model.json`, and add that host to `connect-src` in `vercel.json`.

## Tamil and other languages

ChatGPT is right that an English model should not be trusted with Tamil or with Tamil-English
mixing. sherpa-onnx does not publish a streaming Tamil model today, so **Tamil keeps using
Deepgram Nova-3 or the browser's recognition**, exactly as before, and Whisper still checks every
Tamil word after the take. When a streaming model for a language appears, put it in
`public/speech-models/<code>/` (for Tamil, `ta`) with `--from <folder> --lang ta`; Prompter9
picks it up with no code change. Supported model kinds: transducer (encoder, decoder, joiner),
Zipformer2 CTC, Paraformer and NeMo CTC.

`model.json` looks like this:

```json
{
  "name": "sherpa-onnx-streaming-zipformer-en-20M-2023-02-17",
  "type": "transducer",
  "files": { "encoder": "encoder-epoch-99-avg-1.int8.onnx", "decoder": "decoder-epoch-99-avg-1.onnx", "joiner": "joiner-epoch-99-avg-1.int8.onnx", "tokens": "tokens.txt" },
  "sampleRate": 16000,
  "featureDim": 80,
  "version": "2026-12-30"
}
```

Change `version` when you replace a model's files, so phones download the new one.

## Testing checklist

- Settings > Free on-device listening says *Ready on this device* after *Get it ready now*.
- Under the Record button: "AI Auto Sync listens in English, to match the script, on this
  device (free, private)".
- Read a paragraph: the text moves with you; stop talking and it waits.
- Turn Wi-Fi off after the first download: AI Auto Sync still follows you.
- Android Chrome and iPhone Safari (served over HTTPS, as on Vercel), a one-hour take included.
- Tamil script: AI Auto Sync uses Deepgram or the browser, as before.

## Files

| File | What it does |
|---|---|
| `src/modules/prompter/deviceListener.js` | The listener (same methods as the Deepgram and browser ones), model check, download, cache |
| `public/device-listen.js` | The Web Worker that runs sherpa-onnx |
| `scripts/sherpa-copy.mjs` | Prepares the engine for browsers (`public/sherpa/`) |
| `scripts/speech-models.mjs` | Gets a model (`npm run speech:models`) |
| `tests/device.test.js` | Runs the prepared engine as a browser would |
