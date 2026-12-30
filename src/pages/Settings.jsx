import { useEffect, useState } from 'react';
import { AudioLines, Camera, Cpu, Gauge, HardDrive, Keyboard, Lightbulb, LogOut, Palette, RefreshCw, Sparkles, Type, UserRound } from 'lucide-react';
import { whisperReady } from '../modules/recording/whisper.js';
import { Button, Choice, Drop, Notice, Progress, Select, Slider, Swatches, Toggle, when } from '../components/ui.jsx';
import { LayoutChoice, SpeedControl, TextAreaControl, TextSizeControl, TopLinesControl } from '../components/QuickSetup.jsx';
import { useApp, useData } from '../state/app.jsx';
import { signOut } from '../modules/storage/firebase.js';
import { signOutCloud } from '../modules/storage/cloud.js';
import { signOutLocal, useLocalAccount } from '../modules/storage/localAccounts.js';
import { syncNow } from '../modules/storage/sync.js';
import { formatBytes, storageEstimate } from '../modules/storage/db.js';
import { FRAME_RATES, RESOLUTIONS } from '../modules/camera/camera.js';
import { FONTS, TEXT_COLORS } from '../modules/prompter/look.js';
import ThemePicker from '../components/ThemePicker.jsx';
import Guide from '../components/Guide.jsx';
import { useAppLanguage } from '../components/LanguagePicker.jsx';
import { APP_LANGUAGES, fullyTranslated } from '../i18n/translate.js';
import { installed, isApple, oneMic } from '../modules/device.js';
import { wordsReady } from '../modules/prompter/wordListener.js';
import { deviceCapable, deviceReady, forgetDevice, prepareDevice } from '../modules/prompter/deviceListener.js';
import { LANGUAGES, speechSupported } from '../modules/prompter/voice.js';

const KEYS = [
  ['Space', 'Start, then hold or move the text'], ['R', 'Start or stop recording'], ['P', 'Pause or resume recording'], ['H', 'Hide or show the script'],
  ['Up and down', 'Faster or slower (in manual mode, move the text)'], ['Left and right, or a presenter clicker', 'Previous or next sentence'], ['Home', 'Restart the script'],
];
const MODES = [['manual', 'Manual'], ['timed', 'Timed'], ['voice', 'AI Auto Sync', true]];

export default function Settings() {
  const [cloudWords, setCloudWords] = useState(null);
  useEffect(() => {
    document.title = 'Settings | Prompter9';
    if (oneMic) wordsReady().then(setCloudWords);
  }, []);
  const { settings, updateSettings, defaultLook: look } = useApp();
  const set = (patch) => updateSettings('look', patch);
  const space = useData(storageEstimate);
  const speech = speechSupported();
  const [deviceOk, setDeviceOk] = useState(null);
  useEffect(() => {
    let live = true;
    deviceReady(settings.voice.lang).then((ok) => live && setDeviceOk(ok));
    return () => {
      live = false;
    };
  }, [settings.voice.lang]);
  const [appLang, setAppLang] = useAppLanguage();
  const top = look.layout === 'top';
  return (
    <main className="mx-auto max-w-2xl px-4 pb-20 pt-5 sm:px-6 sm:pt-9">
      <h1 className="text-[clamp(1.8rem,1.3rem+2vw,2.6rem)] font-bold">Settings</h1>
      <p className="mt-1 text-mute">Make Prompter9 feel like yours. Tap a section to open it.</p>
      <Guide page="settings" />
      <div className="mt-6 space-y-3">
        <Drop icon={Type} title="Script on screen" hint="Where it sits, text size, colours" open>
          <LayoutChoice look={look} set={set} />
          {top ? <TopLinesControl look={look} set={set} /> : <TextAreaControl look={look} set={set} />}
          <TextSizeControl look={look} set={set} />
          <Select label="Font" value={look.fontFamily} onChange={(fontFamily) => set({ fontFamily })}>
            {FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </Select>
          <Swatches label="Text colour" value={look.color} colors={TEXT_COLORS} onChange={(color) => set({ color })} />
          {!top && <Toggle label="Match text colour to my clothes" hint="While recording, the words change colour by themselves if they get too close to what you are wearing or what is behind you." checked={look.autoColor} onChange={(autoColor) => set({ autoColor })} />}
          <Toggle label="Highlight the current sentence" checked={look.highlight} onChange={(highlight) => set({ highlight })} />
          {look.highlight && <Swatches label="Highlight colour" value={look.highlightColor} colors={['#FFD32A', '#7CC0FF', '#C9B8FF', '#9CF0B5', '#FFFFFF']} onChange={(highlightColor) => set({ highlightColor })} />}
          <Toggle label="Bold text" checked={look.bold} onChange={(bold) => set({ bold })} />
          <Slider label="Line spacing" value={look.lineSpacing} min={1} max={2.4} step={0.05} format={(v) => v.toFixed(2)} onChange={(lineSpacing) => set({ lineSpacing })} />
          <Slider label="Text width" value={look.textWidth} min={35} max={100} unit="%" onChange={(textWidth) => set({ textWidth })} />
          {!top && (
            <>
              <Slider label="Reading line height" value={look.readLine} min={15} max={85} unit="%" onChange={(readLine) => set({ readLine })} />
              <Slider label="Background behind the text" value={look.bgOpacity} min={0} max={100} unit="%" onChange={(bgOpacity) => set({ bgOpacity })} />
            </>
          )}
          <Choice label="Alignment" value={look.align} options={[['left', 'Left'], ['center', 'Centre']]} onChange={(align) => set({ align })} />
          <Toggle label="Mirror the text" hint="For glass teleprompter rigs. Downloads are never mirrored." checked={look.mirror} onChange={(mirror) => set({ mirror })} />
        </Drop>

        <Drop icon={Gauge} title="Scrolling" hint="Manual, Timed or AI Auto Sync, speed, countdown">
          <Toggle label="Ask how the text moves every time I record" hint="When off, recording starts straight away the way you chose below." checked={settings.askMode !== false} onChange={(askMode) => updateSettings('askMode', askMode)} />
          <Choice label="How the text moves" value={look.mode} options={MODES} onChange={(mode) => set({ mode })} />
          <SpeedControl look={look} set={set} />
          <Choice label="Countdown before recording" value={look.countdown} options={[[0, 'None'], [3, '3 s'], [5, '5 s'], [10, '10 s']]} onChange={(countdown) => set({ countdown })} />
          <Slider label="Wait before the text moves" value={look.startDelay} min={0} max={15} unit=" s" onChange={(startDelay) => set({ startDelay })} />
          <Choice label="Scroll direction" value={look.direction} options={[['up', 'Upwards'], ['down', 'Downwards']]} onChange={(direction) => set({ direction })} />
        </Drop>

        <Drop icon={Camera} title="Camera and calibration" hint="Auto calibration, front or rear, quality">
          <Toggle label="Auto calibration" hint="When the camera opens, the app checks the light and the sound, tunes the camera’s exposure, white balance and focus where your phone allows it, and tells you if something needs you." checked={settings.camera.calibrate !== false} onChange={(calibrate) => updateSettings('camera', { calibrate })} />
          <Choice label="Camera" value={settings.camera.facing} options={[['user', 'Front'], ['environment', 'Rear']]} onChange={(facing) => updateSettings('camera', { facing, deviceId: '' })} />
          <Choice label="Resolution" value={settings.camera.res} options={RESOLUTIONS.map((r) => [r.id, r.label])} onChange={(res) => updateSettings('camera', { res })} />
          <Choice label="Frames per second" value={settings.camera.fps} options={FRAME_RATES.map((f) => [f, String(f)])} onChange={(fps) => updateSettings('camera', { fps })} />
          <Toggle label="Clean up sound" hint="Removes echo and background noise. Turn off for a studio microphone." checked={settings.camera.cleanAudio} onChange={(cleanAudio) => updateSettings('camera', { cleanAudio })} />
          <Toggle label="Fill the screen" hint="When off, you see the whole frame that will be recorded." checked={settings.camera.fill} onChange={(fill) => updateSettings('camera', { fill })} />
        </Drop>

        <Drop icon={Sparkles} title="AI Auto Sync" hint="The language you speak, voice commands">
          {!speech && deviceOk === false && <Notice tone="warn">This browser has no speech recognition. Use Chrome, Edge or Safari for AI Auto Sync. Manual and Timed work everywhere.</Notice>}
          <Select label="Language you speak" value={settings.voice.lang} onChange={(lang) => updateSettings('voice', { lang })}>
            {LANGUAGES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </Select>
          <p className="text-sm text-mute">A script in Tamil, Hindi or another Indian script is heard in that language by itself. This setting is for scripts in English letters.</p>
          {oneMic && cloudWords !== null && (
            <p className="rounded-xl bg-raised px-3 py-2 text-sm">
              {cloudWords ? 'On this phone, AI Auto Sync hears your words through Deepgram, the steadiest way on iPhone and Android.' : 'On this phone, AI Auto Sync uses the phone’s own speech engine. Set up Deepgram on the site for the steadiest results, especially on iPhone.'}
            </p>
          )}
          <Toggle label="Voice commands" hint="Say “start recording”, “stop recording”, “pause script”, “resume script”, “speed up”, “slow down” or “restart script”." checked={settings.voice.commands} disabled={!speech} onChange={(commands) => updateSettings('voice', { commands })} />
        </Drop>

        <Drop icon={Cpu} title="Free on-device listening" hint="AI Auto Sync on this device, no cost">
          <DeviceSetting lang={settings.voice.lang} ok={deviceOk} choice={settings.voice.device || 'auto'} set={(device) => updateSettings('voice', { device })} />
        </Drop>

        <Drop icon={Palette} title="Language and colours" hint="App language, background colour">
          <div>
            <p className="mb-1.5 text-sm">App language</p>
            <div translate="no" role="radiogroup" aria-label="App language" className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
              {APP_LANGUAGES.map(([id, name]) => (
                <button
                  key={id} type="button" role="radio" aria-checked={appLang === id} onClick={() => setAppLang(id)}
                  className={`min-h-10 rounded-xl border px-2 text-sm font-medium transition-colors ${appLang === id ? 'border-violet bg-violet text-onaccent' : 'border-line bg-raised text-ink hover:border-lilac'}`}
                >
                  {name}
                </button>
              ))}
            </div>
            {!fullyTranslated(appLang) && <p className="mt-2 text-sm text-mute">The main screens are translated. Longer help text is shown in English.</p>}
          </div>
          <ThemePicker />
        </Drop>

        <Drop icon={Lightbulb} title="Tips and guidance" hint="Friendly tips on every screen">
          <Toggle
            label="Show tips every time"
            hint="On: a friendly tip on every screen, each time you open it. Off: each tip shows only the first time."
            checked={settings.guide === 'always'}
            onChange={(on) => updateSettings('guide', on ? 'always' : 'first')}
          />
        </Drop>

        <Drop icon={AudioLines} title="Exact check with Whisper" hint="Every word, after each take">
          <WhisperSetting on={settings.whisper !== 'off'} set={(on) => updateSettings('whisper', on ? 'auto' : 'off')} />
        </Drop>

        <Drop icon={UserRound} title="Account" hint="Sign-in, sync, log out">
          <Account />
        </Drop>

        <Drop icon={HardDrive} title="Storage" hint="Space used by recordings">
          {space && (
            <>
              <Progress value={Math.min(1, space.used / space.limit)} label="Storage used" />
              <p className="num"><b className="text-2xl font-bold">{formatBytes(space.used)}</b> <span className="text-mute">used of 50 GB</span></p>
              {space.device < space.limit && <p className="num text-sm text-mute">{`This browser allows about ${formatBytes(space.device)} on this device.`}</p>}
              {isApple && !installed && <Notice tone="warn">On iPhone and iPad, add Prompter9 to your Home Screen before you record: tap Share, then Add to Home Screen. Safari can delete a site’s data after seven days without a visit.</Notice>}
            </>
          )}
        </Drop>

        <Drop icon={Keyboard} title="Keyboard shortcuts" hint="For a keyboard or a Bluetooth presenter">
          <dl className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-x-6 gap-y-2.5 text-sm">
            {KEYS.map(([k, v]) => <div key={k} className="contents"><dt className="font-semibold text-lilac">{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </Drop>
      </div>
    </main>
  );
}

function Account() {
  const { user, sync, syncError, settings, updateSettings, ask } = useApp();
  const local = useLocalAccount();
  const logOut = async () => {
    if (!(await ask({ title: 'Log out of Prompter9?', text: 'Sign in again with your email and password to carry on, on this or any other device.', action: 'Log out' }))) return;
    if (user?.cloud) signOutCloud();
    else if (user) await signOut();
    signOutLocal();
  };

  if (!user) {
    return (
      <>
        {local && <p>Signed in as <b className="font-semibold">{local.email}</b></p>}
        <Notice>This account and its work are kept on this device only, because the site’s account storage is not connected yet. Other people who sign in here do not see your work.</Notice>
        {local && <Button icon={LogOut} onClick={logOut}>Log out</Button>}
      </>
    );
  }
  const status = sync.state === 'syncing' ? 'Syncing' : sync.state === 'uploading' ? `Saving “${sync.name}” to your account: ${Math.round((sync.progress || 0) * 100)}%` : sync.at ? `Everything is saved in your account. Last checked ${when(sync.at).replace('Today, ', 'at ')}` : '';
  return (
    <>
      <p>Signed in as <b className="font-semibold">{user.name ? `${user.name} (${user.email})` : user.email}</b></p>
      <p className="text-sm text-mute">Sign in with the same email and password on any phone or computer to open your scripts, settings and recordings there. Nobody else can see them.</p>
      {syncError ? <Notice tone="error">{syncError}</Notice> : <p className="text-sm text-mute" role="status">{status}</p>}
      <Toggle label="Keep my recordings in my account" hint="Every recording is copied to your account, so it is there when you sign in on another phone or computer. Videos use a lot of mobile data; turn this off to upload them yourself from each recording." checked={settings.cloudBackup !== false} onChange={(v) => { updateSettings('cloudBackup', v); if (v) setTimeout(() => syncNow().catch(() => {}), 400); }} />
      <div className="flex flex-wrap gap-2">
        <Button icon={RefreshCw} busy={sync.state === 'syncing'} onClick={() => syncNow().catch(() => {})}>Sync now</Button>
        <Button icon={LogOut} onClick={logOut}>Log out</Button>
      </div>
    </>
  );
}

/** Whisper checks every word after each take, on the site's own speech service. */
function DeviceSetting({ lang, ok, choice, set }) {
  const [state, setState] = useState({ step: 'idle' });
  const download = async () => {
    setState({ step: 'loading', share: 0 });
    try {
      await prepareDevice(lang, ({ loaded, total }) => setState({ step: 'loading', share: total ? loaded / total : 0 }));
      setState({ step: 'done' });
    } catch (e) {
      setState({ step: 'error', message: e.message });
    }
  };
  const forget = async () => {
    await forgetDevice();
    setState({ step: 'idle' });
  };
  return (
    <div className="space-y-3">
      <p className="text-sm text-mute">
        AI Auto Sync can work out your words on this phone or computer itself, with the free sherpa-onnx speech engine. Nothing leaves the device, it costs nothing, and once downloaded it works without the internet. It shares the camera’s microphone, so it works on iPhone and Android while you record.
      </p>
      <Choice
        label="Which listening comes first"
        value={choice}
        onChange={set}
        disabled={ok === false}
        options={[['auto', 'Deepgram first'], ['first', 'This device first'], ['off', 'Off']]}
      />
      <p className="text-sm text-mute">Deepgram first: the free engine helps when Deepgram is not set up or not answering. This device first: free and private for every take.</p>
      {ok === false && !deviceCapable() && <Notice tone="info">This browser or device cannot run the on-device engine. AI Auto Sync uses Deepgram or the browser’s speech recognition instead.</Notice>}
      {ok === false && deviceCapable() && <Notice tone="info">No on-device speech model for this language is installed on this site yet. The steps are in docs/ON-DEVICE-SPEECH.md. Until then, AI Auto Sync uses Deepgram or the browser’s speech recognition.</Notice>}
      {ok && choice !== 'off' && (
        <div className="space-y-2">
          {state.step === 'loading' && <Progress value={state.share} label="Downloading the speech model" />}
          {state.step === 'done' && <p className="text-sm font-medium text-[#14853A]">Ready on this device. It also works offline now.</p>}
          {state.step === 'error' && <Notice tone="error">{state.message}</Notice>}
          <div className="flex flex-wrap gap-2">
            <Button busy={state.step === 'loading'} onClick={download}>Get it ready now</Button>
            <Button onClick={forget}>Remove from this device</Button>
          </div>
          <p className="text-sm text-mute">Best on Wi-Fi: the model is downloaded once and kept. Without this step it is downloaded the first time you choose AI Auto Sync.</p>
        </div>
      )}
    </div>
  );
}

function WhisperSetting({ on, set }) {
  const [ready, setReady] = useState(null);
  useEffect(() => {
    let live = true;
    whisperReady().then((ok) => live && setReady(ok));
    return () => {
      live = false;
    };
  }, []);
  return (
    <div className="space-y-3">
      <p className="text-sm text-mute">
        AI Auto Sync follows your voice live. After each take, Whisper listens to the whole take again and writes down every word exactly, so your feedback, difficult words and Frame9 come from what you really said.
      </p>
      <Toggle label="Check every word with Whisper" hint="The take's sound goes to this site's own speech service, and nowhere else." checked={on} onChange={set} />
      {ready === false && <Notice tone="info">Whisper is not set up on this site yet. The steps are in docs/WHISPER.md: run the speech service, then add WHISPER_SERVICE_URL and WHISPER_SHARED_SECRET in Vercel.</Notice>}
      {ready && <p className="text-sm font-medium text-[#14853A]">Whisper is ready on this site.</p>}
    </div>
  );
}
