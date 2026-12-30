# Prompter9

Read your script over a live camera preview, record yourself, trim, and download. Built with React, Vite and Tailwind CSS.

## Put it online with Vercel

There is one project and one deployment. The small `api/` folder deploys with it.

1. Sign in to Vercel and open [vercel.com/drop](https://vercel.com/drop).
2. Drag the whole ZIP onto the page. You do not need to unzip it.
3. Choose your team, type a project name, and select **Deploy**.

Vercel recognises the Vite project, builds it and gives you an HTTPS address. That address works on phones, tablets and computers.

**Updating later.** Each drop makes a new project with a new address, and scripts and videos stay with the address they were recorded on. To update the same address, connect the project to GitHub, or run `npx vercel link` once and then `npx vercel --prod` in this folder.

## Version 3.7.1

- **Create account** is on the first sign-in screen again ("Don’t have an account? Create account"), with name, email, phone and password on one screen.
- Terms of Use, Privacy Policy, Help and About now open during `npm run dev` as well as on the live site, with or without the last `/`.

## Version 3.7: a ChatGPT-style sign-in, and pages for Google and AI assistants

- **Sign-in like ChatGPT and Claude**: one calm column in the middle of the screen, the logo on top, **Continue with Google** always first, then email, and Terms, Privacy and Help at the foot. Language choice and the intro stay as they were. Setup for Google: `docs/GOOGLE-SIGN-IN.md`.
- **SEO, GEO and AEO**: six public pages built with every deploy (`/ai-teleprompter/`, `/tamil-teleprompter/`, `/how-to-use/`, `/faq/`, `/privacy/`, `/terms/`), with structured data, a sharing picture, `sitemap.xml`, a `robots.txt` that welcomes AI crawlers, and `llms.txt`. Settings and next steps: `docs/SEO.md`.

## Version 3.6: free on-device listening

- **AI Auto Sync can listen on the device itself**, with the free sherpa-onnx speech engine: no cost, nothing leaves the phone or computer, and it works offline once downloaded. It uses the camera's own microphone, so it is built for iPhone and Android while they record, as well as computers.
- **Your choice of order** in Settings > Free on-device listening: Deepgram first (default), this device first, or off. If one engine stops hearing words, the next takes over in the middle of the take.
- **Light and quick**: the engine runs in its own thread, starts with 64 MB of memory, and stays loaded between takes. *Get it ready now* downloads the model ahead of time.
- **Setup**: `npm run speech:models` (English), or `SPEECH_MODELS=en-small` in Vercel. Tamil keeps Deepgram or the browser, since there is no streaming Tamil model yet. See `docs/ON-DEVICE-SPEECH.md`.
- Settings > Tips and guidance: the *Show all tips again* button is removed.

## Version 3.5: the hybrid Whisper speech engine

- **Live, AI Auto Sync** keeps Deepgram Nova-3 and the phone's own speech recognition, which answer in a fraction of a second, with the smart script matching.
- **After each take, Whisper** (on your own speech service, `speech-service/`, Faster-Whisper) writes down every word exactly, with its time. Prompter9 lines those words up with the script, and the feedback, the words to practise (skipped, said differently, unclear, or hesitated over) and Frame9 come from what you really said. The popup and the take's page update by themselves when Whisper is done.
- **Secure by design**: Vercel gives the browser a ten-minute pass signed with `WHISPER_SHARED_SECRET`; the speech service accepts nothing without it, only from your site, and deletes the sound as soon as it is read.
- **Small uploads**: only the take's sound is sent, about 12 MB for an hour.
- **Setup**: `docs/WHISPER.md` (run it on your computer, put it online with its Dockerfile, choose a model). Without a speech service, the app works exactly as before. Settings > Exact check with Whisper turns it off.

## Version 3.4: a line is never scrolled away before you finish it

- **AI Auto Sync moves line by line.** The line you are reading stays perfectly still until every word in it has been recognised; then the next line glides into its place (about a fifth of a second). Timed and manual scrolling stay smooth. The same rule applies to "Download with script" videos. `tests/linehold.test.js` checks it.
- **Clearer Tamil.** Borrowed or bookish words were replaced with everyday Tamil: a take is "பதிவு" (not "டேக்"), calibration is "சரிசெய்தல்", discard is "நீக்கு", scrolling is "உரை நகரும் வேகம் / திசை", highlight is "வண்ணத்தில் காட்டு", and the modes are "கையால்" and "தானாக, நேரப்படி". Every changed sentence was rewritten whole, so the grammar stays right.
- **Exports always come out whole.** A video exported with the script now always stops at the take's real end, and each export is checked: if the picture came out short or the sound ran on (a damaged recording can do both), it is made again by playing the recording through.
- **Ready for Google Play.** `docs/PLAY-STORE.md` explains publishing as a Trusted Web Activity, which keeps AI Auto Sync working on Android (Deepgram first, Chrome's speech recognition as backup). Templates are in `play-store/`. The app manifest now uses the light colours.

## Version 3.3.1: the look holds on every computer

- **Styles always load.** Tailwind used to find the app's styles by scanning the project, skipping any file a Git ignore rule covers. On a computer where a parent folder (or a global Git setting) ignores `src/`, the app showed with no colours, black borders and a huge logo. `src/index.css` now names the folders to read (`source(none)` with `@source '../src'` and `@source '../index.html'`), so no Git rule can hide them. On other computers the stylesheet is exactly the same as before.
- **No email addresses as names.** Home greets with a first name; an account whose name is an email address is greeted with the part before the @ ("vishnupriyakumaar@gmail.com" becomes "Vishnupriyakumaar").

If the app ever looks unstyled after an update: stop `npm run dev`, run `npm install`, start it again, and press Ctrl+Shift+R in the browser.

## Version 3.3: always five lines ahead, and AI Auto Sync in step with you

- **The line you are reading and the next five lines are always on screen**, clearly visible, in every text area (Top, Middle, Bottom, Whole screen, and the black band) and in both scroll directions (with "Downwards", the next lines sit above the reading line). The space is measured on the real lines, paragraph breaks included. If the screen is too short for very large text, the text gets just small enough to fit; it never changes size while you read. `tests/visible.test.js` checks 60 combinations of area, direction, screen and text size.
- **Choose where the text sits** (Top, Middle, Bottom or Whole screen) in "Before you record" in the editor, in the studio's ⋮ menu, and in Settings.
- **AI Auto Sync in step with the speaker.** Whether you are talking is judged against the room's own background sound, so a quiet voice, a laptop microphone or a TV in the room no longer slow it down. In tests with recognition arriving 0.3 to 1 second late, the text stays level with the speaker on average and never more than about 0.8 of a word behind.

## Version 3.2.2: AI Auto Sync for long, continuous takes

- Never gives up in the middle of a take: while you keep talking and no words come back, it gets a fresh speech engine or a fresh Deepgram connection every four seconds, for as long as the take lasts.
- Phone speech engines (iPhone and Android) that report errors after long takes are restarted, not switched off. An engine that will not start is replaced.
- Deepgram reconnects when a mobile connection stalls, and reconnects the microphone sound if it stops arriving.
- Keeps its place in long scripts even with many misheard words, without jumping to the same sentence in another paragraph.
- The line you are reading and at least the next four lines are always in view (the top band is now at least five lines).
- `tests/longsync.test.js` checks six-minute and one-hour continuous takes.

## Version 3.2.1: AI Auto Sync keeps pace with you

AI Auto Sync now moves in parallel with your speech instead of a line behind: it uses the time each word was said, carries on at your own speed while you are talking, and stops the moment you go quiet. See "AI Auto Sync" below.

## Version 3.2: Frame9, and AI Auto Sync that listens for words

- **Frame9.** After every take, each section gets a score out of 9 from six parts: voice (clear and steady above the room), speed (a natural pace), flow (few difficult words), actions (body movement on camera, not frozen and not restless), expressions (movement around the face) and communication (time spent speaking rather than in long silences). The feedback popup shows the take's Frame9 and each section's score, with ▲ or ▼ for the change since your last take of the same script, and what to work on. Movement is measured on a tiny copy of the camera picture on the device; nothing is uploaded. These are practice guides from sound and movement, not a judge's opinion.
- **Frame9 on Home.** The button at the top shows your overall Frame9 (the average of your daily scores) and the change since the day before. It opens a line graph of your daily Frame9 between a From and a To date, with a table view. Scores are kept in your account settings, so they follow you to other devices and stay after a video is deleted.
- **AI Auto Sync rebuilt** to follow recognised words only (see below).
- **Feedback popup** has just Cancel now.
- **Tips** have no checkbox; Settings › Tips and guidance has one switch, "Show tips every time".
- **Sign-in page** is light like the rest of the app, after the short intro.

## Version 3.1: warmer, and it guides you

- **Language first.** The sign-in page asks for your language before anything else (23 languages, each shown in its own script). The whole app then greets you in it, for example "வணக்கம் Sam!" in Tamil. The language chip on the sign-in card changes it again.
- **Warm welcome.** Home says hello by name, with "Welcome to another exciting session! Your voice, your story, your stage. Let's make every second unforgettable!" and "Let's make some magic!" at the bottom.
- **Tips on every screen.** The first time you open a screen, a small tip points at what matters there. Settings › Tips and guidance has one switch, "Show tips every time", and a button to show every tip again.
- **Feedback popup.** After a take, a short popup (at most four lines) says how each section went, which words need practice, and whether there was background noise or a sudden loud sound, with the time. Cancel closes it; the Feedback button on the video opens it again.
- **Bin button while recording.** The small bin in the recording bar pauses the take and asks: Retake from the start, Delete this take, or Cancel, keep recording.
- **Folders for scripts.** ⋮ › Stored files keeps scripts in folders, like My videos.
- **Long takes.** Video is written to the device every second, so an hour-long take does not fill memory. AI Auto Sync reconnects by itself if the network drops, and wakes the phone's sound engine again after a call or alarm.

## Version 3: the simple app

Everything is free: AI Auto Sync and downloads without the watermark need no payment (the payment gateway is gone).

- **Home** has two big buttons, **Script** and **Record**. Everything else (My videos, Settings, Log out) is in the **three-dot menu** at the top right.
- **Script** opens three choices: **Add your script** (type or paste; no title box, the name comes from the first words), **Upload** (PDF, Word, text) and **Stored files** (your saved scripts).
- After writing, **Before you record** asks the few things that matter: where the script shows, text size and speed. Then **Save** or **Start recording**.
- **Where the script shows:** *Over the video*, or *Top of the screen*: a black band with 2 to 7 lines (4 to start) right under the phone's camera, with your video below it. Moving the text size or the lines slider shows a see-through preview of the real screen.
- **Record** shows only the camera and your script; no buttons across the top. Pressing record asks **Manual, Timed or AI Auto Sync** (switch the question off in Settings › Scrolling).
- **Auto calibration** runs when the camera opens: it checks the light on your face and the noise in the room, lets the camera tune exposure, white balance and focus where the phone allows it, and gives one tip if something needs you. Turn it off or run it again in Settings › Camera and calibration, or in the camera's three-dot menu.
- **Text colour that matches your clothes:** over the video, the app watches the colours behind the text and of your top a few times a second. If they get too close (yellow words on a yellow shirt), the words switch to a colour that stands out, with a contrasting edge, and switch back when they can.
- **Feedback after every take**, section by section (a section is a paragraph): "Hey Wow!!! Nice, this section was so good." or "Hoo No!!! We need an improvement in some of the difficult words.", with the words to practise. With AI Auto Sync it goes by the words it heard; in Manual and Timed it goes by long pauses in your voice mid-sentence.
- **Settings** is a list of drop-down sections: Script on screen, Scrolling, Camera and calibration, AI Auto Sync, Language and colours, Account, Storage, Keyboard shortcuts.
- **Light look** to start. Any background colour can still be chosen in Settings › Language and colours.

## AI Auto Sync: it follows your words, nothing else

AI Auto Sync moves the script **only for words that speech recognition has written down** and that are in your script. Lip movement, mouth opening, microphone loudness and background sound never move it. If nothing can recognise words, it says so plainly and the text stays still; it never falls back to a timer or to lip reading.

- **Speech engines, in order.** 1) Deepgram Nova-3, when the site has a `DEEPGRAM_API_KEY` and Deepgram knows the language (English, Hindi, Tamil, Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi, Urdu, Odia, Assamese; Nepali uses Hindi). It uses the sound the camera is already recording, so it never fights the camera for the microphone. 2) The browser's own speech recognition (Chrome, Edge, Safari). If the first stops answering while you keep speaking, it moves to the second.
- **Moves with you, not a line behind.** Speech engines return each word a moment after it is said. Deepgram reports exactly how long ago each word was said, and the text is placed where you really are. While the microphone hears you talking, the text carries on at your own measured speed from the last recognised word (at most three words ahead), so it moves in parallel with you, slow or fast. In tests with recognition half a second late, it stays level with the speaker on average and never more than about half a word behind (version 3.2 was up to two words behind).
- **Pause and resume.** The moment you go quiet it stops where it is and holds that place. It starts again as soon as your next words are recognised; the exact next word of the script is enough to start it. Loudness alone never starts it: only recognised words do.
- **Skipped paragraphs.** Your words are compared with the whole script. If you jump ahead (or back), it moves to the new place once at least four of your words in a row match there; one or two words never cause a jump. Where a phrase appears twice, the place ahead of you wins.
- **Small slips.** Punctuation, numbers ("12" or "twelve"), changed Tamil and Hindi endings and small recognition errors still match. A recognition correction of a word or two never pulls the text backwards, and one short word alone ("a", "of", a cough heard as "uh") never moves it.
- **The word you just said** gets a soft bar under it, so you can see it heard you.
- **Listening starts with the countdown**, so your first words are not lost.
- **On iPhone without Deepgram**, Safari's own speech engine takes the microphone from the camera. Prompter9 stops it so your recording keeps its sound, and tells you to use Manual or Timed. Set up Deepgram for AI Auto Sync on iPhone.

`tests/autosync.test.js` checks all of this frame by frame: speech, silence, background noise and other voices, silent lip-syncing, skipped paragraphs, resumed speech, repeated phrases, short pauses, Tamil, and a browser with no speech engine.

Settings › AI Auto Sync says which of the two a phone is using.

**Set up Deepgram (about 5 minutes).** Create an account at deepgram.com, open **API Keys** and create a key with **Member** access. In Vercel, open your project › **Settings › Environment Variables**, add `DEEPGRAM_API_KEY` and redeploy. The key stays on the server; phones get a pass that lasts 30 seconds. Deepgram charges per minute of sound listened to; check their current pricing.

**Sound on phones.** iPhone, and Android after a page reload, only let a page use sound once the person taps. Prompter9 has one sound engine for the whole app. The **Record** tap switches it on before the countdown, so the countdown no longer stops word listening or sound following from starting.

## Languages

Choose the app's language from the menu at the top of the phone screen, at the bottom of the side menu on a computer, or in Settings. The menu has English and all 22 languages of India's Eighth Schedule, each written in its own script.

| | Screens | AI Auto Sync listens in |
|---|---|---|
| English, Tamil, Hindi | Every line | The same language |
| Telugu, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi, Odia, Assamese, Urdu, Nepali | Main screens; longer help in English | The same language |
| Maithili, Dogri, Bodo, Sanskrit | Main screens in Hindi | Hindi recogniser, matched to your script's words |
| Konkani | Main screens in Marathi | Marathi recogniser |
| Kashmiri, Sindhi | Main screens in Urdu | Urdu recogniser |
| Santali, Manipuri | English | No browser recognises these letters: use Manual or Timed |

A script's own letters decide the listening language, so a Telugu script is heard in Telugu even if the app is in English. Which languages a phone actually recognises depends on its browser; when nothing can recognise the language, AI Auto Sync says so and the text waits. Spoken commands work in English, Tamil and Hindi.

Translations live in `src/i18n/words.js` (Tamil and Hindi) and `src/i18n/more.js` (the others). Add a line there to translate more text.

## Colours

Settings › Appearance takes any background colour: pick a preset, the colour wheel, or type a colour code. Buttons, text, the logo, the drawings and the app's icon change to match and are checked for contrast, so light colours work too. The camera and prompter areas stay dark so your script stays readable over video.

## AI Auto Sync

AI Auto Sync (in Flow Control and the studio) moves the text with your spoken words. It has no time limit: if the connection drops it keeps trying in the background for as long as you record, and recordings are limited only by storage (50 GB).

## Install it on an iPhone

Open the address in Safari, tap **Share**, then **Add to Home Screen**. Do this before recording: the installed app keeps its own storage, and Safari can clear a website's data after seven days without a visit.

To keep a video, tap **Download video**, then **Save to Photos**, then **Save Video**.

If AI Auto Sync does not start in the installed app, open the address in Safari instead. Timed scrolling works in both.

## Storage: 50 GB

The limit is set to 50 GB in `src/modules/storage/db.js`, and Settings shows how much is used. Videos are kept on the device that recorded them, so the device also needs that much room: browsers allow a site roughly 60% of the disk in Chrome, Edge and Safari, and less in some others. If a device allows less than 50 GB, Settings says how much.

With the account store connected (see Accounts below), each account also keeps up to 50 GB of videos in the cloud, and the server enforces that limit.

## Run it on your computer

Install [Node.js](https://nodejs.org), the current LTS version, then in this folder:

```bash
npm install
npm run dev
```

`npm run dev:phone` serves over HTTPS so a phone on the same Wi-Fi can use its camera. Accept the certificate warning on the phone.

## Accounts: one account on every phone and computer

People only type their details. There is no email code, no Google or Apple sign-in, and nothing for them to set up.

- **Create account:** user name, email, phone number (10 digits), password (at least 8 characters, with an eye button) and the password again. The account is made and signed in at once.
- **Sign in:** the same email and password open the same account on any phone or computer, at the same time.
- **Forgot password?** Enter the account's email and phone number. If both match, **Choose a new password** opens. After saving, every device signs in again with the new password.
- **Log out** is at the bottom of the sidebar on computers, in the top bar on phones, and in Settings › Account.

**What follows the account.** Scripts, folders, drafts, settings and recordings. Changes reach the other devices within a minute (the app checks when it comes back to the front and every 45 seconds). Every finished recording is uploaded by itself, one at a time, with progress in the sidebar and in Settings; on the other device it appears at once and plays as soon as its upload finishes, so keep the app open on the recording device until then. Downloads with or without the watermark work on every device. Deleting something on one device deletes it everywhere. **Settings › Keep my recordings in my account** turns automatic video uploads off for people on mobile data; each recording then has a **Save to the cloud** button.

**Privacy between people.** Each account sees only its own work, on its own devices and on shared ones: when Priya signs in on Sam's laptop she sees nothing of Sam's, and the server refuses any request for another account's files. Logged out, the app shows nothing. Passwords and phone numbers are stored only as salted scrypt hashes, never as typed. Sign-in, sign-up and the phone check have try limits against guessing.

**About the phone check.** Many people may know someone's email and phone number, so this check is weaker than a code sent by SMS. A reset works once, within 10 minutes, and allows 5 tries per 15 minutes from one connection.

### Switch it on (once, about one minute)

Accounts and recordings are kept in a private **Vercel Blob** store that belongs to your Vercel project. Nothing goes into the code.

1. Open your project on [vercel.com](https://vercel.com) › **Storage** › **Create Database** (or **Create Storage**) › **Blob** › **Continue**.
2. Set access to **Private**, give it a name such as `prompter9`, and create it. When asked, connect it to the Prompter9 project for all environments. Vercel adds the store's credentials to the project by itself.
3. **Deployments** › the newest one › **⋯** › **Redeploy**.

That is all. Open the site and create an account; Settings › Account then says "Everything is saved in your account".

Until the store is connected (and when you run the app with `npm run dev`), accounts still work but are kept in the browser on that device only, with the same privacy between accounts. After you connect the store, people sign in once more; making an account with the same email moves that device's work into it.

**Cost.** Vercel Blob is billed by storage and transfer, with a free allowance on every plan; video takes the most space. Each account is limited to 50 GB. Check Vercel's Blob pricing page before many people use the app.

**Running it on your computer with the real accounts:** install the Vercel CLI, run `vercel link` and `vercel env pull .env.local` in this folder, then `npm run dev`. Without that, accounts are kept in your browser.

To change the intro, replace `public/intro/prompter9-intro.mp4` and `.webm` (and `prompter9-logo.jpg`, its last frame). Keep the logo in the same place in the frame, because the header crops to it.

## What each browser can do

| | Chrome and Edge | Safari (Mac, iPhone) | Firefox |
|---|---|---|---|
| Record, pause, trim, download | Yes | Yes | Yes |
| Manual and timed scrolling | Yes | Yes | Yes |
| AI Auto Sync and commands | Yes, needs internet | Yes, varies by version | No |
| Upload a folder | Yes | Yes on Mac | Yes on computers |

AI Auto Sync uses Deepgram when it is set up, otherwise the browser's own speech recognition, and follows only words that are in the script. A script written in Tamil, Hindi or another Indian script is heard in that language automatically. On phones, each visit to the studio starts a fresh page, because phone speech engines often stop answering after their first session. If there is no speech recognition at all, AI Auto Sync says so and you can choose Manual or Timed.

Some phones give the microphone to one thing at a time. The text then follows you, but the video can come out without sound; the app tells you after the take. The step below fixes that.

### Optional: AI Auto Sync and sound together on phones

With a [Deepgram](https://deepgram.com) key, phones recognise words from the recording's own sound, so nothing competes for the microphone.

1. Create an account at [console.deepgram.com](https://console.deepgram.com) and make an API key with the **Member** role.
2. In Vercel, open the project, then Settings > Environment Variables. Add `DEEPGRAM_API_KEY` with the key as its value. Never put the key in the code.
3. Redeploy. `https://YOUR-SITE/api/listen` should then show `{"ready":true}`.

Deepgram charges by the minute of sound. Anyone who can open your site can use it, so watch the usage in the Deepgram console. `npm run dev` does not run `api/`, so test this on the Vercel address.

Videos download as MP4 where the browser can encode it, otherwise as WebM.

## How it is organised

```
src/
  modules/
    scripts/     reading PDF, DOC, DOCX, TXT; words, sentences, timing
    prompter/    position engine, layout, drawing, voice matching
    camera/      devices, permissions, two-camera mode, native hook
    recording/   recorder, timeline, trimming and export
    storage/     IndexedDB, accounts (cloud.js, localAccounts.js), sync
  components/    shared interface pieces, the moving background
  pages/         the nine screens
tests/           npm test
docs/NATIVE.md   recording both cameras in a native app
```

How the script overlay works: the camera is always recorded clean. The app also logs where the script was at each moment. Choosing **With script** redraws the text into each frame on a canvas during export, so every take can be downloaded both ways.

Recordings are written to disk every second. If the browser closes mid-take, the dashboard offers to recover it.
