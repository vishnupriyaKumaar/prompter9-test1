# Whisper in Prompter9: the hybrid speech engine

Prompter9 uses two kinds of speech recognition, each for what it does best.

```
                      Your microphone (the same one the camera records)
                                     |
            +------------------------+-------------------------+
            |                                                  |
   LIVE, while you speak                          AFTER the take, every word exactly
   Deepgram Nova-3  (first choice)                Whisper on your own speech service
   the phone's own speech engine (backup)         (speech-service/, Faster-Whisper)
            |                                                  |
   Smart script matching                          Exact words with their times,
   (repeats, skipped paragraphs, Tamil endings)   lined up against the script
            |                                                  |
   AI Auto Sync: the text moves                   Feedback, difficult words and Frame9
   line by line as you read                       from what you really said
```

Whisper is very accurate, but it works on whole stretches of sound rather than word by word as
you speak, so it is not used to move the text. It checks the take once you stop.

## What happens after a take

1. The app makes a small copy of the take's sound: one channel, 16 kHz, Opus. An hour of
   speaking is about 12 MB.
2. It asks your Vercel site (`/api/whisper`) for a pass that lasts ten minutes. The pass is signed
   with `WHISPER_SHARED_SECRET`; the secret itself never reaches the phone.
3. It sends the sound to your speech service as a background job, with the take's language and the
   start of the script (so Whisper spells names and terms the script's way), and checks back every
   few seconds until the words are ready.
4. The words are lined up with the script. A word counts as **to practise** when it was:
   - skipped (one to three words missed in a row; four or more in a row is a part skipped on purpose),
   - said as a different word,
   - unclear (Whisper was less than 45% sure of it), or
   - started after a long stop in the middle of a sentence.
5. The feedback popup and Frame9 update by themselves. The take shows "Every word checked by
   Whisper". If you leave the screen first, the check continues next time you open the take.

Settings > Exact check with Whisper turns it off, and shows whether the site has it set up.
Without a speech service, everything works as before, from the live listening.

## Run the speech service on your computer

You need Python 3.11.

```powershell
cd speech-service
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1        # macOS / Linux: source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
copy .env.example .env            # macOS / Linux: cp .env.example .env
```

If PowerShell refuses to activate: `Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass`

Fill in `speech-service/.env`. Make the shared secret with
`python -c "import secrets; print(secrets.token_urlsafe(40))"`, then start it:

```powershell
uvicorn main:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000/health; it should say `"status": "online"`. The first take downloads
the model (about 480 MB for `small`).

Then tell Prompter9 where it is, in `.env.local` in the main project folder:

```
WHISPER_SERVICE_URL=http://127.0.0.1:8000
WHISPER_SHARED_SECRET=the same secret as in speech-service/.env
```

Restart `npm run dev`, record a take, and watch for "Whisper is checking every word".

## Put it online

Vercel cannot run Whisper (the model is too big and takes too long), so the speech service runs on
its own server. Any host that runs a Dockerfile works: Render, Railway, Fly.io, Google Cloud Run,
or your own machine.

1. Create a service from the `speech-service` folder, using its `Dockerfile`.
2. Give it at least 2 GB of memory for `small` (4 GB for `medium`). A GPU makes it many times faster;
   then set `WHISPER_DEVICE=cuda` and `WHISPER_COMPUTE_TYPE=float16`.
3. Set its settings: `WHISPER_SHARED_SECRET`, `ALLOWED_ORIGINS=https://YOUR-SITE.vercel.app`,
   `WHISPER_MODEL`, `WHISPER_DEVICE`, `WHISPER_COMPUTE_TYPE`.
4. In Vercel (Project > Settings > Environment Variables) add `WHISPER_SERVICE_URL` (the service's
   https address) and the same `WHISPER_SHARED_SECRET`.
5. **Allow the address in `vercel.json`**: in the `Content-Security-Policy` line, add the service's
   address to `connect-src`, for example `connect-src 'self' https://prompter9-speech.onrender.com …`.
   Without this the browser blocks the upload, and Prompter9 says so on the take's page.
6. Deploy. Settings > Exact check with Whisper should say "Whisper is ready on this site".

### Choosing a model

| Model | Speed on a normal CPU | Accuracy | Memory |
|---|---|---|---|
| `base` | fast | good for clear English | about 1 GB |
| `small` (default) | about real time | good; decent Tamil and Hindi | about 2 GB |
| `medium` | slower than real time | better for Indian languages | about 4 GB |
| `large-v3` | needs a GPU | best | GPU with 10 GB |

Long takes run as background jobs, one at a time by default (`MAX_JOBS`), and the results are kept
for an hour.

### The original Whisper instead of Faster-Whisper

Faster-Whisper runs the same Whisper models several times faster with less memory. To use the
original OpenAI Whisper project (the `whisper-main` code) instead: `pip install -r requirements-openai.txt`,
set `WHISPER_ENGINE=openai`, and make sure `ffmpeg` is installed. It needs PyTorch and more memory.

## Privacy

The take's sound goes only to your own speech service, which deletes it as soon as the words are
written, and forgets the words after an hour. Mention this in the Play Store data safety form.

## Tests

- App: `npm test` (`tests/whisper.test.js` covers the lining-up and feedback, including Tamil and
  an hour-long take).
- Speech service: `pip install -r requirements-dev.txt`, then `python -m pytest speech-service/tests`
  (uses a stand-in engine, so no model download).
