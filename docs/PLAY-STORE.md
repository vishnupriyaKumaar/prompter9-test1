# Putting Prompter9 on the Google Play Store

Prompter9 goes on Google Play as a **Trusted Web Activity (TWA)**: Google's own way to publish a
web app as an Android app. The app runs in the phone's Chrome engine, full screen, with no
address bar. That matters for AI Auto Sync:

| | Trusted Web Activity (this guide) | A web view wrapper (Capacitor, Cordova) |
|---|---|---|
| Camera and recording | Same as Chrome | Needs extra native code |
| AI Auto Sync with Deepgram | Works | Works |
| AI Auto Sync with the phone's own speech recognition | Works (Chrome's) | **Missing**: Android web views have no speech recognition |
| Updates | Every Vercel deploy reaches the app at once | Each change needs a new store release |

So the TWA keeps AI Auto Sync working on every Android phone with Chrome (almost all of them),
with Deepgram first and Chrome's speech recognition as the backup.

## What you need

- The site live on Vercel with HTTPS, and `DEEPGRAM_API_KEY` set in Vercel (Project > Settings >
  Environment Variables). Deepgram is the steadiest engine on phones for long takes.
- A Google Play developer account (one-time fee).
- On your computer: Node.js, and Java 17 (Bubblewrap offers to install it and the Android tools).

## Steps

1. **Install Bubblewrap**, Google's tool for TWAs:

   ```bash
   npm install -g @bubblewrap/cli
   ```

2. **Create the Android project** in a new, empty folder (not inside the Prompter9 folder):

   ```bash
   bubblewrap init --manifest https://YOUR-SITE.vercel.app/manifest.webmanifest
   ```

   Answer its questions. Use the package name `in.sevenmps.prompter9` (or your own; it can never be
   changed later). `play-store/twa-manifest.example.json` shows good answers. Let it create a new
   signing key and keep the key file and its passwords safe: every future update needs them.

3. **Build the app**:

   ```bash
   bubblewrap build
   ```

   This makes `app-release-bundle.aab` (for Play) and `app-release-signed.apk` (to try on a phone).

4. **Link the app to the site**, so Android opens it full screen with no address bar:

   ```bash
   bubblewrap fingerprint list
   ```

   Copy `play-store/assetlinks.template.json` to `public/.well-known/assetlinks.json`, put your
   package name and the SHA-256 fingerprint in it, and deploy to Vercel. Check that
   `https://YOUR-SITE.vercel.app/.well-known/assetlinks.json` opens.

   When you upload to Play with **Play App Signing** (the default), Google signs the app with its
   own key. Add that key's SHA-256 too: Play Console > your app > Test and release > App integrity >
   App signing > "SHA-256 certificate fingerprint". The file can list both fingerprints.

5. **Try it on a phone**: `bubblewrap install` (phone connected with USB debugging), or copy the APK
   to the phone. Check: no address bar at the top, the camera and microphone prompts appear, a take
   records, and AI Auto Sync follows your voice.

6. **Upload to Play**: Play Console > Create app > Test and release > Production (or Internal
   testing first) > upload `app-release-bundle.aab`.

## What Play asks for

- **Data safety form**: the app uses the camera and microphone. When AI Auto Sync is on and Deepgram
  is set up, sound is sent to Deepgram to turn speech into words, and is not kept by Prompter9.
  Videos and scripts are stored on the phone, and in your Vercel Blob store only for signed-in
  accounts that save to the cloud. Declare: audio (voice), photos and videos, email address (for
  accounts).
- **Privacy policy link**: required because of camera and microphone use.
- **Screenshots**: at least two phone screenshots; 1080 x 1920 works well.
- **Content rating** questionnaire: a productivity app with no user-to-user sharing.

## Updates

Changes to the app's screens and features need only a Vercel deploy; the Play app shows them the
next time it opens. Build and upload a new `.aab` (with a higher `appVersion` in
`twa-manifest.json`) only when you change the app's name, icon, package or colours.

## iPhone

Apple's App Store does not accept Trusted Web Activities. On iPhone, people use Prompter9 from
Safari and can add it to the Home Screen (Share > Add to Home Screen), where it opens full screen.
AI Auto Sync on iPhone needs Deepgram (`DEEPGRAM_API_KEY`), because Safari's own speech engine
takes the microphone from the camera.
