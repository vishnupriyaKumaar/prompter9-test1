import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft, Camera, Check, Trash2, EllipsisVertical, Eye, EyeOff, Hand, LoaderCircle, Minus, Pause, Play, Plus, RotateCcw, ScanFace, ScrollText, Settings as SettingsIcon, Sparkles, Square, SwitchCamera, Timer, X,
} from 'lucide-react';
import { Button, Choice, Drop, Select, Swatches, Toggle } from '../components/ui.jsx';
import PrompterCanvas from '../components/PrompterCanvas.jsx';
import DarkZone from '../components/DarkZone.jsx';
import { LayoutChoice, SpeedControl, TextAreaControl, TextSizeControl } from '../components/QuickSetup.jsx';
import { TEXT_COLORS, bandLook, topBandHeight } from '../modules/prompter/look.js';
import { themeVars } from '../modules/theme.js';
import Guide from '../components/Guide.jsx';
import { regionOf } from '../modules/prompter/render.js';
import { calibrate } from '../modules/camera/calibrate.js';
import { watchColours } from '../modules/camera/autoColor.js';
import { useApp, useData, useLatest } from '../state/app.jsx';
import { getScript, listScripts } from '../modules/storage/repo.js';
import { askToPersist, storageEstimate, storageMessage } from '../modules/storage/db.js';
import { PrompterEngine } from '../modules/prompter/engine.js';
import { SpeechListener, VoiceFollower, languageName, listenLanguage, hearAs, soundOnly, matchCommand, speechSupported, speechUsed } from '../modules/prompter/voice.js';
import { WordListener, deepgramLanguage, wordsReady } from '../modules/prompter/wordListener.js';
import { DeviceListener, deviceReady, prepareDevice } from '../modules/prompter/deviceListener.js';
import { isApple, oneMic } from '../modules/device.js';
import { audioOn } from '../modules/audio.js';
import { FRAME_RATES, RESOLUTIONS, facingOf, levelMeter, listDevices, openCamera, openVideoOnly, resolution, stopStream } from '../modules/camera/camera.js';
import { openDual } from '../modules/camera/dual.js';
import { nativeDual, recordDualNative } from '../modules/camera/native.js';
import { TakeRecorder } from '../modules/recording/recorder.js';
import { saveToDevice } from '../modules/recording/exporter.js';
import { SAMPLE_SCRIPT, formatTime, textToDoc, tokenize } from '../modules/scripts/text.js';

const STEP = 10; // words per minute per tap of - or +

// Said whenever AI Auto Sync cannot work here. The text never moves by itself instead.
const NO_EARS = 'AI Auto Sync needs speech recognition, and none is available here: word listening (Deepgram) is not set up on this site, and this browser cannot turn speech into words in this language. Choose Manual or Timed, or open Prompter9 in Chrome, Edge or Safari.';

export default function StudioPage() {
  const { id } = useParams();
  const [script, setScript] = useState(undefined);
  // A phone's speech engine works best fresh, so each new visit to the studio starts a clean page.
  const [fresh] = useState(() => !(oneMic && speechUsed())); // decided once, when the studio opens
  useEffect(() => {
    if (!fresh) window.location.reload();
  }, [fresh]);
  useEffect(() => {
    let live = true;
    setScript(undefined);
    (id ? getScript(id) : Promise.resolve(null)).then((s) => live && setScript(s || null));
    return () => {
      live = false;
    };
  }, [id]);
  if (script === undefined || !fresh) return <div className="fixed inset-0 bg-black" />;
  return <Studio key={id || 'none'} script={script} />;
}

function Studio({ script }) {
  const navigate = useNavigate();
  const { settings, updateSettings, defaultLook, toast, ask } = useApp();
  const look = defaultLook; // one set of choices for every script, kept in Settings
  const cam = settings.camera;

  const [phase, setPhase] = useState('ready'); // ready | countdown | recording | paused | saving
  const [count, setCount] = useState(0);
  const [stream, setStream] = useState(null);
  const [cameraError, setCameraError] = useState(null);
  const [opening, setOpening] = useState(false);
  const [devices, setDevices] = useState({ cameras: [], mics: [] });
  const [dual, setDual] = useState(null);
  const [mirrored, setMirrored] = useState(true);
  const [panel, setPanel] = useState(null); // null | 'text' | 'camera' | 'scripts'
  const [visible, setVisible] = useState(true);
  const [scrolling, setScrolling] = useState(false);
  const [voice, setVoice] = useState('off');
  const [warning, setWarning] = useState('');
  const [choosing, setChoosing] = useState(false); // the Manual / Timed / AI Auto Sync question
  const [trying, setTrying] = useState(false); // "Try a script": a sample script scrolls over the live camera, nothing is recorded
  const [calib, setCalib] = useState(null); // { step } while working, then the result
  const [colours, setColours] = useState(null); // text colours picked to stand out from your clothes
  const [viewH, setViewH] = useState(() => window.innerHeight);
  useEffect(() => {
    const on = () => setViewH(window.innerHeight);
    addEventListener('resize', on);
    return () => removeEventListener('resize', on);
  }, []);
  const top = look.layout === 'top';
  const band = top ? topBandHeight(look, viewH) : 0;
  // What is drawn: in the black band, the chosen colours; over the video, colours that stand out from it.
  const shown = useMemo(() => {
    if (top) return bandLook(look, band);
    return look.autoColor && colours ? { ...look, color: colours.color, highlightColor: colours.highlight } : look;
  }, [look, top, band, colours]);
  const tokens = useMemo(() => tokenize(script?.doc || textToDoc(trying ? SAMPLE_SCRIPT : '')), [script, trying]);
  const total = tokens.words.length;
  const lang = useMemo(() => listenLanguage(tokens.words, settings.voice.lang), [tokens, settings.voice.lang]);
  const engine = useMemo(() => new PrompterEngine({ total }), [total]);
  if (import.meta.env.VITE_TEST_HOOKS) window.__p9 = engine; // read by the automatic phone tests only
  const [earsFailed, setEarsFailed] = useState(false);
  const ownEars = speechSupported() && !earsFailed && !soundOnly(lang); // the browser recognises your words, on phones too
  // AI Auto Sync moves the text only for words that speech recognition has written down.
  // Deepgram Nova-3 comes first whenever this site has it set up and it knows the language;
  // the browser's own speech recognition is second. Never lips, loudness or a timer.
  // null while the site is being asked.
  const [wordsOnline, setWordsOnline] = useState(null);
  const [cloudFailed, setCloudFailed] = useState(false);
  useEffect(() => {
    if (cloudFailed || !deepgramLanguage(hearAs(lang))) {
      setWordsOnline(false);
      return undefined;
    }
    let current = true;
    setWordsOnline(null);
    wordsReady().then((ok) => current && setWordsOnline(ok), () => current && setWordsOnline(false));
    return () => {
      current = false;
    };
  }, [lang, cloudFailed]);
  // Free on-device listening (sherpa-onnx) when this site has a model for the language. It comes
  // after Deepgram, or first when Settings says so, and before the browser's own recognition.
  const deviceChoice = settings.voice.device || 'auto';
  const [deviceOn, setDeviceOn] = useState(null);
  const [deviceFailed, setDeviceFailed] = useState(false);
  useEffect(() => {
    if (deviceChoice === 'off' || deviceFailed) {
      setDeviceOn(false);
      return undefined;
    }
    let current = true;
    setDeviceOn(null);
    deviceReady(hearAs(lang)).then((ok) => current && setDeviceOn(ok), () => current && setDeviceOn(false));
    return () => {
      current = false;
    };
  }, [lang, deviceChoice, deviceFailed]);
  const useDevice = Boolean(deviceOn) && (deviceChoice === 'first' || !wordsOnline);
  const checking = wordsOnline === null || deviceOn === null;
  const noEars = !checking && !wordsOnline && !deviceOn && !ownEars; // nothing here can turn speech into words
  const follower = useMemo(() => {
    const f = new VoiceFollower(tokens.words, look.wpm);
    f.seek(engine.pos);
    return f;
  }, [tokens]); // eslint-disable-line react-hooks/exhaustive-deps
  const usesVoice = look.mode === 'voice';
  engine.wpm = look.wpm;
  engine.follower = follower;

  const video = useRef(null);
  const stage = useRef(null);
  const recorder = useRef(null);
  const listener = useRef(null);
  const clock = useRef(null);
  const meterBar = useRef(null);
  const loudness = useRef(null);
  const heard = useRef({ all: 0, silent: 0 }); // looks at the sound in this take; a microphone that was taken away gives exact silence
  const speedLabel = useRef(null);
  const countdown = useRef(null);
  const lastLoud = useRef(0); // when the microphone last heard a voice
  const alive = useRef(true);
  const live = useLatest({ phase, look: shown, visible, usesVoice, stream, dual, trying });
  const [sideways, setSideways] = useState(false); // a phone held on its side
  useEffect(() => {
    const q = matchMedia('(max-height: 500px) and (orientation: landscape)');
    const read = () => setSideways(q.matches);
    read();
    q.addEventListener('change', read);
    return () => q.removeEventListener('change', read);
  }, []);
  const recording = phase === 'recording' || phase === 'paused';

  useEffect(() => {
    document.title = 'Recording studio | Prompter9';
  }, []);
  useEffect(() => {
    if (engine.mode !== look.mode) engine.setMode(look.mode);
  }, [engine, look.mode]);

  /* Look changes apply at once and are kept in Settings for every script */
  const setLook = useCallback((patch) => updateSettings('look', patch), [updateSettings]);

  /* Camera */
  const attach = useCallback((next, isDual) => {
    setStream(next);
    if (video.current) {
      video.current.srcObject = next;
      video.current.play().catch(() => {});
    }
    setMirrored(!isDual && facingOf(next.getVideoTracks()[0]) === 'user');
  }, []);

  const closeCamera = useCallback(() => {
    live.current.dual?.close();
    stopStream(live.current.stream);
    live.current.stream = null;
    live.current.dual = null;
    setDual(null);
    setStream(null);
  }, [live]);

  const startCamera = useCallback(async (patch = {}) => {
    const c = { ...cam, ...patch };
    setOpening(true);
    setCameraError(null);
    closeCamera();
    try {
      const next = await openCamera({ ...c, res: resolution(c.res) });
      if (!alive.current) {
        stopStream(next);
        return null;
      }
      attach(next, false);
      live.current.stream = next;
      if (next.micError) toast(`Recording without sound. ${next.micError.message}`, { tone: 'error' });
      setDevices(await listDevices());
      return next;
    } catch (e) {
      if (alive.current) setCameraError(e.message);
      return null;
    } finally {
      if (alive.current) setOpening(false);
    }
  }, [cam, attach, closeCamera, toast, live]);

  useEffect(() => {
    alive.current = true;
    startCamera();
    askToPersist();
    return () => {
      alive.current = false;
      clearInterval(countdown.current);
      listener.current?.stop();
      // Leaving mid-take (say, with the browser's Back button) still saves it.
      const r = recorder.current;
      recorder.current = null;
      const release = () => {
        live.current.dual?.close();
        stopStream(live.current.stream);
      };
      if (r) r.stop().catch(() => {}).finally(release);
      else release();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const changeCamera = (patch) => {
    updateSettings('camera', patch);
    startCamera(patch);
  };

  const switchCamera = async () => {
    if (dual) return dual.swap();
    const old = stream.getVideoTracks()[0];
    const { cameras } = devices;
    const touch = matchMedia('(pointer: coarse)').matches;
    const patch = touch || cameras.length < 2
      ? { facing: facingOf(old) === 'user' ? 'environment' : 'user', deviceId: '' }
      : { deviceId: cameras[(cameras.findIndex((c) => c.deviceId === old.getSettings().deviceId) + 1) % cameras.length].deviceId };
    old.stop(); // phones allow one open camera at a time
    const options = { ...cam, ...patch, res: resolution(cam.res) };
    try {
      const track = await openVideoOnly(options);
      const next = new MediaStream([track, ...stream.getAudioTracks()]);
      attach(next, false);
      updateSettings('camera', patch);
    } catch (e) {
      toast(e.message, { tone: 'error' });
      startCamera();
    }
    return undefined;
  };

  const toggleDual = async (on) => {
    if (!on) return startCamera();
    setOpening(true);
    const audio = stream?.getAudioTracks() || [];
    stream?.getVideoTracks().forEach((t) => t.stop());
    try {
      const d = await openDual(devices.cameras, 30);
      audio.forEach((t) => d.stream.addTrack(t));
      setDual(d);
      attach(d.stream, true);
      toast('Both cameras are on. Switch swaps the large and small pictures.');
    } catch (e) {
      audio.forEach((t) => t.stop());
      toast(e.message, { tone: 'error' });
      await startCamera();
    }
    setOpening(false);
    return undefined;
  };

  useEffect(() => {
    if (!stream) return undefined;
    const meter = levelMeter(stream);
    loudness.current = meter;
    const t = setInterval(() => {
      const level = meter.read();
      if (level > 0.08) lastLoud.current = performance.now();
      heard.current.all++;
      if (level < 0.0001) heard.current.silent++;
      if (meterBar.current) meterBar.current.style.transform = `scaleX(${level})`;
    }, 80);
    return () => {
      clearInterval(t);
      loudness.current = null;
      meter.close();
    };
  }, [stream]);

  /* Auto calibration: once each time the camera opens */
  const calibrated = useRef(null);
  const runCalibration = useCallback(async () => {
    const s = live.current.stream;
    if (!s || !video.current) return;
    calibrated.current = s.id;
    setCalib({ step: 'Calibrating the camera' });
    await new Promise((ok) => setTimeout(ok, 600)); // the level meter needs a moment
    try {
      const out = await calibrate({
        video: video.current, track: s.getVideoTracks()[0], meter: loudness.current, hasMic: s.getAudioTracks().length > 0,
        onStep: (step) => alive.current && setCalib((c) => (c?.step ? { step } : c)),
      });
      if (!alive.current || live.current.stream !== s) return;
      floor.current = out.floor;
      setCalib(out);
      setTimeout(() => alive.current && setCalib((c) => (c === out ? null : c)), out.tips.length ? 7000 : 3500);
    } catch {
      setCalib(null);
    }
  }, [live]);
  const floor = useRef(0);
  useEffect(() => {
    if (!stream || settings.camera.calibrate === false || calibrated.current === stream.id || recording) return undefined;
    const t = setTimeout(runCalibration, 300);
    return () => clearTimeout(t);
  }, [stream, settings.camera.calibrate, runCalibration]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Text colour that stands out from your clothes (over-the-video layout only) */
  useEffect(() => {
    if (!stream || top || !look.autoColor || !video.current) {
      setColours(null);
      return undefined;
    }
    const w = watchColours(video.current, {
      area: () => {
        const h = stage.current?.clientHeight || 1;
        const reg = regionOf(look, h, sideways ? 84 : 150);
        return { top: reg.top / h, bottom: (reg.top + reg.height) / h };
      },
      preferred: () => ({ color: look.color, highlight: look.highlightColor }),
      onChange: setColours,
    });
    return () => w.stop();
  }, [stream, top, look.autoColor, look.color, look.highlightColor, look.position, sideways]); // eslint-disable-line react-hooks/exhaustive-deps


  /* Script controls */
  const playScript = useCallback((delay = 0) => {
    engine.play(delay);
    setScrolling(true);
  }, [engine]);
  const pauseScript = useCallback(() => {
    engine.pause();
    setScrolling(false);
  }, [engine]);
  const jumpTo = useCallback((pos) => {
    engine.seek(pos);
    listener.current?.restart();
  }, [engine]);
  const restartScript = useCallback(() => {
    jumpTo(0);
    if (live.current.phase === 'recording' || live.current.trying) playScript(0);
  }, [jumpTo, playScript, live]);
  const changeSpeed = useCallback((d) => setLook({ wpm: engine.setWpm(live.current.look.wpm + d) }), [engine, setLook, live]);
  const jumpSentence = (d) => {
    const { sentences, words } = tokens;
    if (!words.length) return;
    const now = words[Math.min(words.length - 1, Math.floor(engine.pos))].sentence;
    jumpTo(sentences[Math.min(sentences.length - 1, Math.max(0, now + d))].start);
  };

  /* Try a script: the sample script moves over the live camera exactly as it does in a real take */
  const startTrying = () => {
    setPanel(null);
    setVisible(true);
    if (look.mode === 'voice' && noEars) setLook({ mode: 'timed' });
    setTrying(true);
  };
  const stopTrying = () => {
    pauseScript();
    setPanel(null);
    setTrying(false);
  };
  const tryMode = (mode) => {
    if (mode === 'voice' && noEars) return toast(NO_EARS, { tone: 'error' });
    setLook({ mode });
    engine.setMode(mode);
    if (mode === 'manual') pauseScript();
    else playScript(0);
    return undefined;
  };
  // Runs once the sample script is on screen (it brings its own engine).
  useEffect(() => {
    if (trying && engine.mode !== 'manual') playScript(1);
  }, [trying, engine, playScript]);

  /* Recording */
  const begin = async () => {
    const s = live.current.stream;
    if (!s || !alive.current) return setPhase('ready');
    const { width, height, frameRate } = { ...s.getVideoTracks()[0].getSettings() };
    const v = video.current;
    const w = v.videoWidth || width;
    const h = v.videoHeight || height;
    const mbps = [...RESOLUTIONS].reverse().find((r) => Math.min(w, h) >= r.h * 0.95)?.mbps || 2.5;
    const r = new TakeRecorder({
      stream: s,
      bitrate: mbps * 1e6 * ((frameRate || 30) > 45 ? 1.5 : 1),
      meta: {
        name: `${script?.title || 'Recording'}, ${new Date().toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`,
        scriptId: script?.id || null,
        scriptDoc: script?.doc || null,
        width: w,
        height: h,
        thumb: grabThumb(v),
        stage: { w: stage.current.clientWidth, h: stage.current.clientHeight },
      },
      onWarning: setWarning,
      onFailure: (e) => stopTake(`${e.message} The recording up to that point was saved.`),
    });
    try {
      await r.start();
    } catch (e) {
      toast(`Recording could not start. ${storageMessage(e)}`, { tone: 'error' });
      return setPhase('ready');
    }
    r.floor = floor.current;
    recorder.current = r;
    heard.current = { all: 0, silent: 0 };
    setPhase('recording');
    setWarning('');
    engine.seek(0);
    if (total) playScript(live.current.look.startDelay);
    return undefined;
  };

  /** The record button: first ask how the text should move (unless that is switched off in Settings). */
  const askThenStart = () => {
    if (live.current.phase !== 'ready' || live.current.trying) return;
    setPanel(null);
    if (settings.askMode !== false && total) setChoosing(true);
    else if (live.current.look.mode === 'voice' && noEars) {
      toast(NO_EARS, { tone: 'error' });
      setChoosing(true);
    } else start();
  };
  const chooseMode = (mode) => {
    if (mode === 'voice' && noEars) return toast(NO_EARS, { tone: 'error' });
    setChoosing(false);
    setLook({ mode });
    engine.setMode(mode);
    live.current.look = { ...live.current.look, mode };
    start();
  };

  const start = async () => {
    if (live.current.phase !== 'ready') return;
    setPanel(null);
    live.current.phase = 'countdown';
    setPhase('countdown');
    if (!live.current.stream && !(await startCamera())) return setPhase('ready');
    const { free } = await storageEstimate();
    if (free < 20 * 1024 * 1024) {
      toast('Storage is full. Delete or download old recordings, then record again.', { tone: 'error' });
      return setPhase('ready');
    }
    if (free < 200 * 1024 * 1024 && !(await ask({ title: 'Storage is nearly full', text: 'There may be room for only a few minutes of video. Delete old recordings to make space.', action: 'Record anyway' }))) return setPhase('ready');
    let n = live.current.look.countdown;
    if (!n) return begin();
    setCount(n);
    countdown.current = setInterval(() => {
      n -= 1;
      setCount(n);
      if (n <= 0) {
        clearInterval(countdown.current);
        begin();
      }
    }, 1000);
    return undefined;
  };
  const cancelCountdown = () => {
    clearInterval(countdown.current);
    setPhase('ready');
  };

  const pauseTake = () => {
    recorder.current?.pause();
    recorder.current.scriptWasMoving = engine.playing;
    engine.pause();
    setPhase('paused');
  };
  const resumeTake = () => {
    recorder.current?.resume();
    if (recorder.current?.scriptWasMoving) engine.play(0);
    setPhase('recording');
  };

  const finish = async (message) => {
    const r = recorder.current;
    if (!r) return null;
    recorder.current = null;
    setPhase('saving');
    pauseScript();
    try {
      const rec = await r.stop();
      if (message) toast(message, { tone: 'error' });
      return rec;
    } catch (e) {
      if (e.blob) {
        saveToDevice(e.blob, `${r.meta.name.replace(/[:/,]/g, ' ')}.${e.blob.type.includes('mp4') ? 'mp4' : 'webm'}`);
        toast('The app’s storage is full, so the recording was sent to your downloads instead.', { tone: 'error' });
      } else toast(storageMessage(e), { tone: 'error' });
      setPhase('ready');
      return null;
    }
  };
  /* The small bin while recording: pause, then Retake (start again) or Delete (throw it away). */
  const [binning, setBinning] = useState(false);
  const [throwing, setThrowing] = useState(false);
  const askBin = () => {
    if (live.current.phase === 'recording') pauseTake();
    setBinning(true);
  };
  const keepGoing = () => {
    setBinning(false);
    resumeTake();
  };
  const throwAway = async (retake) => {
    setBinning(false);
    const r = recorder.current;
    recorder.current = null;
    pauseScript();
    setThrowing(true);
    setPhase('saving');
    await r?.discard().catch(() => {});
    engine.seek(0);
    setThrowing(false);
    live.current.phase = 'ready';
    setPhase('ready');
    if (retake) {
      toast('Fresh start. Take a breath, you’ve got this!');
      setTimeout(start, 60);
    } else toast('That take is deleted. Ready when you are.');
  };

  const stopTake = async (message) => {
    const silent = live.current.usesVoice && live.current.stream?.getAudioTracks().length && heard.current.silent > heard.current.all / 2;
    const rec = await finish(message);
    if (rec && silent) toast('This video may have no sound, because your phone gave the microphone to AI Auto Sync. Play it to check.', { tone: 'error' });
    if (rec && alive.current) navigate(`/videos/${rec.id}`, { replace: true });
  };

  // Leaving the page while recording: ask, then save.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => recording && Boolean(recorder.current) && currentLocation.pathname !== nextLocation.pathname);
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    ask({ title: 'Stop recording?', text: 'The video so far will be saved to My videos.', action: 'Stop and save', cancel: 'Keep recording' }).then(async (ok) => {
      if (!ok) return blocker.reset();
      const rec = await finish();
      if (rec) toast('Recording saved');
      return blocker.proceed();
    });
  }, [blocker.state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!recording) return undefined;
    const warn = (e) => e.preventDefault();
    addEventListener('beforeunload', warn);
    let lock;
    const keepAwake = () => document.visibilityState === 'visible' && navigator.wakeLock?.request('screen').then((l) => (lock = l), () => {});
    keepAwake();
    document.addEventListener('visibilitychange', keepAwake);
    return () => {
      removeEventListener('beforeunload', warn);
      document.removeEventListener('visibilitychange', keepAwake);
      lock?.release().catch(() => {});
    };
  }, [recording]);

  const recordNative = async () => {
    try {
      const out = await recordDualNative({ text: tokens.words.map((w) => w.text).join(' '), look });
      if (out) saveToDevice(out.blob, 'Dual camera recording.mp4');
    } catch (e) {
      toast(e.message, { tone: 'error' });
    }
  };

  /* Voice */
  const commandsOn = settings.voice.commands && ownEars && wordsOnline === false;
  // Listening starts with the countdown, so the first words of the take are not lost.
  const listening = Boolean(stream) && !checking && (commandsOn || (usesVoice && !noEars && (recording || phase === 'countdown' || trying)));
  const actions = useLatest({
    'start-recording': () => phase === 'ready' && !trying && start(),
    'stop-recording': () => recording && stopTake(),
    'pause-script': () => (recording || trying) && pauseScript(),
    'resume-script': () => (phase === 'recording' || trying) && playScript(0),
    'restart-script': restartScript,
    'speed-up': () => changeSpeed(STEP * 2),
    'slow-down': () => changeSpeed(-STEP * 2),
  });
  useEffect(() => {
    if (!listening) return undefined;
    const l = new (useDevice ? DeviceListener : wordsOnline ? WordListener : SpeechListener)({
      stream,
      lang: hearAs(lang),
      onStatus: setVoice,
      onFatal: (message, { soft } = {}) => {
        if (soft) return toast(message);
        toast(message, { tone: 'error' });
        setVoice('off');
        if (useDevice) setDeviceFailed(true); // carry on with word listening or the browser's recognition
        else if (wordsOnline) setCloudFailed(true); // carry on with the browser's own speech recognition
        else setEarsFailed(true); // never fall back to lips, loudness or a timer: the text waits for words
      },
      onText: (text, { isFinal, latest, lag }) => {
        // Deepgram says how long ago each word was said; the browser's engine does not, so allow its typical delay.
        if (live.current.usesVoice && (live.current.phase === 'recording' || live.current.trying) && engine.playing) follower.feed(text, performance.now() / 1000, lag ?? 0.45);
        if (!commandsOn || !isFinal) return;
        const at = Math.floor(engine.pos);
        const command = matchCommand(latest, tokens.words.slice(Math.max(0, at - 15), at + 30).map((w) => w.text).join(' '));
        if (command) {
          toast(`Heard “${command.replace('-', ' ')}”`);
          actions.current[command]();
        }
      },
    });
    listener.current = l;
    l.start();
    // A speech engine can go deaf in a long take (phones' engines do, and mobile connections
    // stall). While you keep talking and no words come back for four seconds, it gets a fresh
    // engine or a fresh connection, again and again for as long as the take lasts: AI Auto Sync
    // never gives up in the middle of a take. Loudness only tells that you are talking; it never
    // moves the text.
    let misses = 0;
    let results = 0;
    const watch = setInterval(() => {
      const now = live.current;
      if ((l.results || 0) !== results) {
        results = l.results || 0; // words came back: the engine hears
        misses = 0;
      }
      if (!(now.usesVoice && (now.phase === 'recording' || now.trying) && engine.playing) || l.quietFor < 4) return;
      const speaking = !audioOn() || performance.now() - lastLoud.current < 2500;
      if (!speaking) return; // a pause in the reading, not a deaf engine
      misses++;
      l.restart(true);
      if (misses === 2) setVoice('reconnecting');
      // On a computer both engines can listen alongside the camera, so after three tries the
      // other one takes over. Phones stay with word listening, which shares the camera's microphone.
      if (misses === 3 && useDevice && (wordsOnline || (ownEars && !oneMic))) {
        toast('On-device listening is not hearing words, so AI Auto Sync switched to another speech engine.');
        setDeviceFailed(true);
      } else if (misses === 3 && !useDevice && wordsOnline && ownEars && !oneMic) {
        toast('Word listening is not answering, so AI Auto Sync switched to this browser’s own speech recognition.');
        setCloudFailed(true);
      }
    }, 1000);
    // iPhone sometimes silences the camera's microphone while its speech engine runs. The
    // recording's sound matters more, so the speech engine gives way.
    const track = stream.getAudioTracks()[0];
    let muteTimer;
    const muted = () => {
      if (wordsOnline || useDevice || !isApple || live.current.phase !== 'recording') return;
      // A blink of a mute while the engine starts a new session is normal; only a lasting one counts.
      clearTimeout(muteTimer);
      muteTimer = setTimeout(() => track.muted && gaveWay(), 2000);
    };
    const gaveWay = () => {
      if (live.current.phase !== 'recording') return;
      toast('iPhone took the microphone from the camera for its own speech engine, so that engine was stopped and your recording keeps its sound. AI Auto Sync on iPhone needs word listening (Deepgram) set up on this site. For now, choose Manual or Timed.', { tone: 'error' });
      setEarsFailed(true);
    };
    track?.addEventListener('mute', muted);
    return () => {
      clearTimeout(muteTimer);
      track?.removeEventListener('mute', muted);
      clearInterval(watch);
      l.stop();
      listener.current = null;
      setVoice('off');
    };
  }, [listening, lang, commandsOn, tokens, engine, follower, wordsOnline, useDevice, stream]); // eslint-disable-line react-hooks/exhaustive-deps

  // Loads the on-device model as soon as AI Auto Sync is chosen (downloaded only the first time),
  // so the take starts listening at once.
  useEffect(() => {
    if (usesVoice && useDevice) prepareDevice(hearAs(lang)).catch(() => setDeviceFailed(true));
  }, [usesVoice, useDevice, lang]);

  // Frame9: how much you move (actions) and how lively your face is (expressions), measured on a
  // tiny copy of the picture four times a second. Nothing leaves the device.
  useEffect(() => {
    if (phase !== 'recording') return undefined;
    const W = 40;
    const H = 30;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    let before = null;
    const t = setInterval(() => {
      const v = video.current;
      if (!v?.videoWidth || !ctx) return;
      try {
        ctx.drawImage(v, 0, 0, W, H);
        const px = ctx.getImageData(0, 0, W, H).data;
        const grey = new Float32Array(W * H);
        for (let i = 0; i < W * H; i++) grey[i] = (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11) / 255;
        if (before) {
          let all = 0;
          let face = 0;
          let faceN = 0;
          for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
              const d = Math.abs(grey[y * W + x] - before[y * W + x]);
              all += d;
              // where a face usually is: the upper middle of the picture
              if (x >= W * 0.3 && x < W * 0.7 && y >= H * 0.08 && y < H * 0.55) {
                face += d;
                faceN++;
              }
            }
          }
          recorder.current?.see(all / (W * H), face / faceN);
        }
        before = grey;
      } catch {
        /* a frame that could not be read */
      }
    }, 250);
    return () => clearInterval(t);
  }, [phase]);

  // If speech recognition is lost for good in the middle of a take, say so plainly.
  useEffect(() => {
    if (noEars && usesVoice && (phase === 'recording' || phase === 'paused')) toast(NO_EARS, { tone: 'error' });
  }, [noEars]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Frame loop, shared by the screen and the recording's timeline */
  const voiceAt = useRef(0);
  const frame = (dt, now) => {
    const l = live.current;
    const wasPlaying = engine.playing;
    // Are you talking right now? This never moves the text; it only lets the text keep pace
    // after recognised words, and stops it the moment you go quiet.
    if (engine.mode === 'voice') {
      const rms = loudness.current?.rms();
      if (!audioOn() || rms === undefined) follower.talking = null;
      else {
        // Measured against the room's own background level, so a quiet voice, a laptop microphone
        // or a TV in the room still count correctly.
        if (rms > Math.max(0.012, (recorder.current?.floor || 0.006) * 2.2)) voiceAt.current = now;
        follower.talking = now - voiceAt.current < 0.45; // bridges the short gaps between words
      }
    }
    const pos = l.phase === 'paused' ? engine.pos : engine.tick(dt, now);
    if (wasPlaying && !engine.playing && engine.finished) setScrolling(false);
    const spoken = engine.mode === 'voice' ? Math.floor(follower.heard) : -1;
    const r = recorder.current;
    if (r) {
      r.log(pos, spoken, l.visible, l.look, loudness.current?.rms());
      if (clock.current) clock.current.textContent = formatTime(Math.floor(r.time));
    }
    if (speedLabel.current) speedLabel.current.textContent = engine.mode === 'voice' ? `You: ${follower.wpm}` : l.look.wpm;
    return { pos, spoken, visible: l.visible, target: engine.target };
  };
  const scrub = (pos) => {
    if (engine.mode === 'manual') engine.target = pos;
    else jumpTo(pos);
  };

  /* Keyboard, including presenter clickers, which send Page Up and Page Down */
  const keys = useLatest((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || document.querySelector('dialog[open]')) return;
    const manual = engine.mode === 'manual';
    const act = {
      ' ': () => (trying ? !manual && (engine.playing ? pauseScript() : playScript(0)) : phase === 'ready' ? askThenStart() : phase === 'countdown' ? cancelCountdown() : phase === 'recording' && !manual && (engine.playing ? pauseScript() : playScript(0))),
      r: () => (phase === 'ready' ? askThenStart() : recording && stopTake()),
      p: () => (phase === 'recording' ? pauseTake() : phase === 'paused' && resumeTake()),
      h: () => setVisible((v) => !v),
      ArrowUp: () => (manual ? engine.nudge(-4) : changeSpeed(5)),
      ArrowDown: () => (manual ? engine.nudge(4) : changeSpeed(-5)),
      PageUp: () => jumpSentence(-1),
      PageDown: () => jumpSentence(1),
      ArrowLeft: () => jumpSentence(-1),
      ArrowRight: () => jumpSentence(1),
      Home: restartScript,
      Escape: () => (binning ? keepGoing() : choosing ? setChoosing(false) : panel ? setPanel(null) : trying ? stopTrying() : phase === 'countdown' && cancelCountdown()),
    }[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!act || (e.key === ' ' && e.target.tagName === 'BUTTON')) return;
    e.preventDefault();
    act();
  });
  useEffect(() => {
    const on = (e) => keys.current(e);
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [keys]);

  const glass = '!border-white/20 !bg-black/50 !text-white backdrop-blur-md hover:!bg-black/75';
  const track = stream?.getVideoTracks()[0];
  const busy = phase === 'countdown' || phase === 'saving';
  const modeIcon = { manual: Hand, timed: Timer, voice: Sparkles }[engine.mode] || Timer;
  const ModeIcon = modeIcon;

  return (
    <DarkZone className="fixed inset-0 select-none overflow-hidden bg-black text-white">
      {/* Top of the screen: a black band holding a few lines, closest to the camera */}
      {top && (
        <div className="absolute inset-x-0 top-0 z-[1] bg-black pt-[env(safe-area-inset-top)]" style={{ height: `calc(${band}px + env(safe-area-inset-top))` }}>
          <PrompterCanvas tokens={tokens} look={shown} frame={frame} onScrub={total ? scrub : undefined} label={total ? 'Your script, at the top of the screen' : ''} className="!absolute inset-0 top-[env(safe-area-inset-top)]" guide={false} />
        </div>
      )}
      <div ref={stage} className="absolute inset-x-0 bottom-0" style={{ top: top ? `calc(${band}px + env(safe-area-inset-top))` : 0 }}>
        <video ref={video} muted playsInline autoPlay className={`size-full ${cam.fill ? 'object-cover' : 'object-contain'} ${mirrored ? '-scale-x-100' : ''}`} />
        {/* Over the video. Also runs without a script, because it drives the recording clock. */}
        {!top && <PrompterCanvas tokens={tokens} look={shown} frame={frame} onScrub={total ? scrub : undefined} clear={trying ? (sideways ? 130 : 215) : sideways ? 84 : 150} label={total ? 'Your script over the camera' : ''} className="!absolute inset-0" />}
      </div>

      {warning && <div className="absolute inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-10 mx-auto max-w-md rounded-2xl bg-black/80 px-4 py-3 text-sm" role="alert">{warning}</div>}

      {phase === 'countdown' && count > 0 && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-black/45">
          <div className="text-center">
            <p key={count} className="count num text-[min(38vh,50vw)] font-bold leading-none text-cue [font-stretch:125%]" role="status">{count}</p>
            <Button className={`${glass} mt-6`} onClick={cancelCountdown}>Cancel</Button>
          </div>
        </div>
      )}
      {phase === 'saving' && <div className="absolute inset-0 z-20 grid place-items-center bg-black/70 text-xl font-semibold" role="status">{throwing ? 'Clearing that take' : 'Saving your recording'}</div>}

      {!stream && !opening && cameraError && (
        <div className="absolute inset-0 z-10 grid place-items-center p-6">
          <div className="max-w-md rounded-3xl bg-white p-6 text-[#1A1430]">
            <Camera size={28} className="text-[#6A3DF0]" aria-hidden />
            <h1 className="mt-3 text-xl font-semibold">The camera is not on</h1>
            <p className="mt-2 text-[#5E5779]">{cameraError}</p>
            <div className="mt-5 flex gap-2">
              <Button kind="primary" icon={Camera} onClick={() => startCamera()}>Try again</Button>
              <Button onClick={() => navigate('/')}>Go home</Button>
            </div>
          </div>
        </div>
      )}
      {opening && !stream && <p className="absolute inset-0 grid place-items-center p-8 text-center text-white/80" role="status">Starting the camera. If the browser asks, allow the camera and microphone.</p>}
      {stream && !total && phase === 'ready' && panel !== 'scripts' && !choosing && (
        <div className="absolute inset-0 z-[2] grid place-items-center p-6">
          <div className="max-w-sm rounded-3xl bg-black/70 p-6 text-center backdrop-blur">
            <p className="text-lg font-semibold">{script ? 'This script is empty' : 'Which script will you read?'}</p>
            <p className="mt-1 text-white/70">You can also record without one.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button kind="record" icon={ScrollText} onClick={() => (script ? navigate(`/editor/${script.id}`) : setPanel('scripts'))}>{script ? 'Write the script' : 'Choose a script'}</Button>
              {!script && <Button icon={Play} className={glass} onClick={startTrying}>Try a script</Button>}
            </div>
          </div>
        </div>
      )}

      {/* Auto calibration result */}
      {calib && !recording && !busy && !trying && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(9.5rem+env(safe-area-inset-bottom))] z-10 flex justify-center px-4 short:bottom-24">
          <div className="rise-in max-w-sm rounded-2xl bg-black/70 px-4 py-3 text-sm backdrop-blur-md" role="status">
            {calib.step ? (
              <p className="flex items-center gap-2"><LoaderCircle size={16} className="animate-spin" aria-hidden />{calib.step}…</p>
            ) : (
              <>
                <p className="flex items-center gap-2 font-semibold"><ScanFace size={17} aria-hidden className="text-cue" />Calibrated</p>
                <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-white/85">
                  <Mark ok={calib.light === 'good'}>Light</Mark>
                  <Mark ok={calib.sound === 'good'}>Sound</Mark>
                  {calib.adjusted && <Mark ok>Camera tuned</Mark>}
                  {!top && look.autoColor && <Mark ok>Text colour</Mark>}
                </p>
                {calib.tips.map((t) => <p key={t} className="mt-1.5 text-cue">{t}</p>)}
              </>
            )}
          </div>
        </div>
      )}

      {/* Bottom controls */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-linear-to-t from-black/70 via-black/30 to-transparent pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] pt-12 [&>*]:pointer-events-auto">
        {recording && (
          <div className="mx-auto mb-3 flex w-fit items-center gap-1.5">
            <span className="num flex h-9 items-center gap-2 rounded-full bg-black/60 px-3.5 text-base font-semibold" role="timer" aria-label="Recording time">
              <span className={`size-2.5 rounded-full ${phase === 'paused' ? 'bg-white/60' : 'animate-pulse bg-live'}`} />
              <span ref={clock}>0:00</span>
              <ModeIcon size={15} aria-label={engine.mode === 'voice' ? 'AI Auto Sync' : engine.mode === 'manual' ? 'Manual' : 'Timed'} className="text-cue" />
            </span>
            {engine.mode === 'timed' && (
              <>
                <Button size="sm" icon={Minus} className={glass} aria-label="Slower" onClick={() => changeSpeed(-STEP)} />
                <span className="num rounded-full bg-black/55 px-2.5 py-1.5 text-sm font-semibold"><span ref={speedLabel}>{look.wpm}</span> wpm</span>
                <Button size="sm" icon={Plus} className={glass} aria-label="Faster" onClick={() => changeSpeed(STEP)} />
              </>
            )}
            {engine.mode !== 'manual' && <Button size="sm" disabled={phase === 'paused'} icon={scrolling ? Pause : Play} className={glass} aria-label={scrolling ? 'Hold the text' : 'Move the text'} onClick={() => (scrolling ? pauseScript() : playScript(0))} />}
            <Button size="sm" icon={RotateCcw} className={glass} aria-label="Back to the start of the script" onClick={restartScript} />
            <Button size="sm" icon={Trash2} className={glass} aria-label="Retake or delete this take" title="Retake or delete" onClick={askBin} />
          </div>
        )}
        {trying && (
          <div className="mx-auto mb-3 max-w-2xl">
            <p className="mb-2 text-center text-sm font-medium text-white" role="status">
              {{ manual: 'Drag the text up or down to move it.', timed: 'The text moves by itself. Change the speed to suit you.', voice: 'Read the words aloud. The text follows your voice.' }[look.mode]} <span className="text-cue">Nothing is recorded.</span>
            </p>
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <div role="radiogroup" aria-label="How should the text move?" className="flex rounded-full bg-black/60 p-1 backdrop-blur-md">
                {[['manual', 'Manual'], ['timed', 'Timed'], ['voice', 'AI Auto Sync']].map(([id, name]) => (
                  <button
                    key={id} type="button" role="radio" aria-checked={look.mode === id} onClick={() => tryMode(id)}
                    className={`h-8 rounded-full px-3 text-sm font-semibold transition-colors ${look.mode === id ? 'bg-cue text-black' : 'text-white hover:bg-white/15'}`}
                  >
                    {name}
                  </button>
                ))}
              </div>
              {look.mode === 'timed' && (
                <span className="flex items-center gap-1.5">
                  <Button size="sm" icon={Minus} className={glass} aria-label="Slower" onClick={() => changeSpeed(-STEP)} />
                  <span className="num rounded-full bg-black/55 px-2.5 py-1.5 text-sm font-semibold">{look.wpm} wpm</span>
                  <Button size="sm" icon={Plus} className={glass} aria-label="Faster" onClick={() => changeSpeed(STEP)} />
                </span>
              )}
              <Button size="sm" icon={RotateCcw} className={glass} aria-label="Back to the start of the script" onClick={restartScript} />
              <Button size="sm" kind="record" icon={ScrollText} onClick={() => { stopTrying(); setPanel('scripts'); }}>Choose a script</Button>
            </div>
          </div>
        )}
        {!busy && (
          <div className="mx-auto grid max-w-md grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="flex justify-start gap-2">
              {recording ? (
                <Button icon={phase === 'paused' ? Play : Pause} className={glass} onClick={phase === 'paused' ? resumeTake : pauseTake} aria-label={phase === 'paused' ? 'Resume recording' : 'Pause recording'} />
              ) : (
                <>
                  <Button icon={ArrowLeft} className={glass} aria-label={trying ? 'Stop trying' : 'Leave the camera'} onClick={() => (trying ? stopTrying() : navigate(script ? `/editor/${script.id}` : '/'))} />
                  <Button id="studio-more" icon={EllipsisVertical} className={glass} aria-label="Recording settings" aria-expanded={panel === 'more'} onClick={() => setPanel(panel === 'more' ? null : 'more')} />
                </>
              )}
            </div>
            {trying ? (
              <button
                type="button" disabled={look.mode === 'manual'} aria-label={scrolling ? 'Hold the text' : 'Move the text'} onClick={() => (scrolling ? pauseScript() : playScript(0))}
                className="grid size-[78px] place-items-center rounded-full border-4 border-white bg-black/45 text-white transition-opacity disabled:opacity-40 short:size-16"
              >
                {scrolling ? <Pause size={30} aria-hidden /> : <Play size={30} aria-hidden />}
              </button>
            ) : <button
              id="studio-record" type="button" onClick={() => (recording ? stopTake() : askThenStart())} disabled={(!stream && !cameraError) || opening} aria-label={recording ? 'Stop recording' : 'Start recording'}
              className="grid size-[78px] place-items-center rounded-full border-4 border-white bg-black/25 transition-opacity disabled:opacity-40 short:size-16"
            >
              <span className={`bg-live transition-all duration-200 ${recording ? 'size-7 rounded-md' : 'size-[60px] rounded-full short:size-12'}`} />
            </button>}
            <div className="flex justify-end gap-2">
              <Button icon={visible ? EyeOff : Eye} className={glass} aria-label={visible ? 'Hide the script' : 'Show the script'} disabled={!total} onClick={() => setVisible(!visible)} />
              {!recording && <Button icon={SwitchCamera} className={glass} aria-label={dual ? 'Swap pictures' : 'Switch camera'} disabled={!stream || opening || devices.cameras.length < 2} onClick={switchCamera} />}
            </div>
          </div>
        )}
      </div>

      {/* Retake or delete, from the bin while recording */}
      {binning && (
        <div className="fade-in absolute inset-0 z-30 flex items-end justify-center bg-black/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center">
          <section role="dialog" aria-modal="true" aria-label="Retake or delete" className="rise-in w-full max-w-sm rounded-[28px] bg-white p-5 text-[#1A1430] shadow-2xl sm:p-6">
            <h2 className="text-xl font-bold">Not feeling this take?</h2>
            <p className="mt-1 text-[#5E5779]">The recording is paused. Every great speaker has a few of these.</p>
            <div className="mt-5 space-y-2.5">
              <Button kind="record" icon={RotateCcw} size="lg" className="w-full" onClick={() => throwAway(true)}>Retake from the start</Button>
              <Button icon={Trash2} size="lg" className="w-full !border-[#F3C9CF] !bg-[#FFF1F2] !text-[#B4232F]" onClick={() => throwAway(false)}>Delete this take</Button>
              <Button size="lg" className="w-full !border-[#E4E0F0] !bg-white !text-[#2A2540]" onClick={keepGoing}>Cancel, keep recording</Button>
            </div>
          </section>
        </div>
      )}

      {/* How should the text move? Asked every time recording starts. */}
      {choosing && (
        <div className="fade-in absolute inset-0 z-30 flex items-end justify-center bg-black/55 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center" onClick={(e) => e.target === e.currentTarget && setChoosing(false)}>
          <section aria-label="How should the text move?" className="rise-in w-full max-w-md rounded-[28px] bg-white p-5 text-[#1A1430] shadow-2xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <h2 className="text-xl font-bold">How should the text move?</h2>
              <button type="button" aria-label="Close" onClick={() => setChoosing(false)} className="grid size-9 shrink-0 place-items-center rounded-full hover:bg-[#F1EEFA]"><X size={20} aria-hidden /></button>
            </div>
            <div className="mt-4 space-y-2.5">
              <ModeButton icon={Hand} title="Manual" text="You move it, by dragging the text." current={look.mode === 'manual'} onClick={() => chooseMode('manual')} />
              <ModeButton icon={Timer} title="Timed" text={`It scrolls by itself at ${look.wpm} words a minute.`} current={look.mode === 'timed'} onClick={() => chooseMode('timed')} />
              <ModeButton icon={Sparkles} title="AI Auto Sync" text={noEars ? 'Not available here: no speech recognition. Choose Manual or Timed.' : checking ? 'Getting word listening ready…' : 'It listens and follows your words: it moves when you speak and waits when you stop.'} current={look.mode === 'voice'} onClick={() => chooseMode('voice')} glow={!noEars} />
            </div>
            <p className="mt-4 text-center text-sm text-[#5E5779]">Recording starts after a {look.countdown || 0}-second countdown.</p>
          </section>
        </div>
      )}

      {panel && (
        <Sheet title={{ more: 'Recording settings', scripts: 'Choose a script' }[panel]} onClose={() => setPanel(null)}>
          {panel === 'scripts' && <ScriptPicker current={script?.id} onPick={(s) => { setPanel(null); navigate(`/studio/${s}`, { replace: true }); }} />}
          {panel === 'more' && (
            <div className="space-y-3">
              <Drop title="Script" open={!script}>
                <p translate="no" className="truncate font-semibold">{script?.title || 'No script chosen'}</p>
                <Button icon={ScrollText} onClick={() => setPanel('scripts')}>Choose another script</Button>
              </Drop>
              <Drop title="Script on screen" open>
                <LayoutChoice look={look} set={setLook} />
                {!top && <TextAreaControl look={look} set={setLook} />}
                <TextSizeControl look={look} set={setLook} />
                <SpeedControl look={look} set={setLook} />
                {!top && <Toggle label="Match text colour to my clothes" hint="If you wear yellow, the words won’t be yellow. The colour changes by itself." checked={look.autoColor} onChange={(autoColor) => setLook({ autoColor })} />}
                <Swatches label="Text colour" value={look.color} colors={TEXT_COLORS} onChange={(color) => setLook({ color })} />
              </Drop>
              <Drop title="Camera">
                <Choice label="Camera" value={dual ? 'both' : mirrored ? 'user' : 'environment'} options={[['user', 'Front'], ['environment', 'Rear']]} onChange={(facing) => changeCamera({ facing, deviceId: '' })} />
                {devices.cameras.length > 0 && (
                  <Select label="Camera device" value={track?.getSettings().deviceId || ''} onChange={(deviceId) => changeCamera({ deviceId })}>
                    {dual && <option value="">Both cameras</option>}
                    {devices.cameras.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
                  </Select>
                )}
                <Choice label="Resolution" value={cam.res} options={RESOLUTIONS.map((r) => [r.id, r.label])} onChange={(res) => changeCamera({ res })} />
                <Choice label="Frames per second" value={cam.fps} options={FRAME_RATES.map((f) => [f, String(f)])} onChange={(fps) => changeCamera({ fps })} />
                {track && !dual && <ActualFormat video={video} track={track} wanted={cam} />}
                {devices.mics.length > 0 && (
                  <Select label="Microphone" value={cam.micId || devices.mics[0].deviceId} onChange={(micId) => changeCamera({ micId })}>
                    {devices.mics.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
                  </Select>
                )}
                <Toggle label="Clean up sound" hint="Removes echo and background noise." checked={cam.cleanAudio} onChange={(cleanAudio) => changeCamera({ cleanAudio })} />
                <Toggle label="Fill the screen" checked={cam.fill} onChange={(fill) => updateSettings('camera', { fill })} />
                <Button icon={ScanFace} disabled={!stream} onClick={() => { setPanel(null); runCalibration(); }}>Calibrate again</Button>
                <Toggle label="Use both cameras at once" hint="Experimental. Few phones allow it in a browser." checked={Boolean(dual)} disabled={devices.cameras.length < 2 || opening} onChange={toggleDual} />
                {nativeDual() && <Button onClick={recordNative}>Record both with the native camera</Button>}
              </Drop>
              {usesVoice && noEars && <p className="text-sm font-medium text-[#B4232F]">{NO_EARS}</p>}
              {usesVoice && !noEars && <p className="text-sm text-mute">AI Auto Sync listens in {languageName(lang)}, to match the script{useDevice ? ', on this device (free, private)' : ''}.</p>}
              <Link to="/settings" className="flex h-12 items-center gap-2 rounded-2xl px-1 font-semibold text-violet"><SettingsIcon size={18} aria-hidden />All settings</Link>
            </div>
          )}
        </Sheet>
      )}
      {phase === 'ready' && stream && !panel && !choosing && !trying && !calib?.step && <Guide page="studio" />}
      <span className="sr-only" role="status">{phase === 'recording' ? `Recording. ${{ manual: 'Manual', timed: 'Timed', voice: 'AI Auto Sync' }[engine.mode]} scrolling.` : ''}</span>
    </DarkZone>
  );
}

function Mark({ ok, children }) {
  return <span className={`inline-flex items-center gap-1 ${ok ? '' : 'text-cue'}`}>{ok ? <Check size={14} aria-hidden /> : <span aria-hidden>!</span>}{children}</span>;
}

function ModeButton({ icon: Icon, title, text, current, onClick, glow }) {
  return (
    <button
      type="button" onClick={onClick}
      className={`flex w-full items-center gap-3.5 rounded-2xl border-2 p-3.5 text-left transition-colors ${current ? 'border-[#6A3DF0] bg-[#6A3DF0]/8' : 'border-[#E4DFF3] hover:border-[#6A3DF0]/50'}`}
    >
      <span className={`grid size-12 shrink-0 place-items-center rounded-xl ${glow ? 'bg-linear-to-br from-[#7B4DFF] to-[#21B6FF] text-white' : 'bg-[#F1EEFA] text-[#6A3DF0]'}`}><Icon size={22} aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold">{title}</span>
        <span className="block text-sm text-[#5E5779]">{text}</span>
      </span>
      {current && <span className="shrink-0 rounded-full bg-[#6A3DF0] px-2.5 py-0.5 text-xs font-semibold text-white">Last used</span>}
    </button>
  );
}


function ActualFormat({ video, track, wanted }) {
  const { frameRate } = track.getSettings();
  const v = video.current;
  if (!v?.videoWidth) return null;
  const short = Math.min(v.videoWidth, v.videoHeight);
  const lower = short < resolution(wanted.res).h * 0.95;
  return <p className="num text-sm text-mute">{lower ? 'This camera’s closest match is ' : 'Recording at '}{v.videoWidth} × {v.videoHeight}{frameRate ? `, ${Math.round(frameRate)} frames per second` : ''}.</p>;
}

function Sheet({ title, onClose, children }) {
  const { theme } = useApp();
  const vars = themeVars(theme); // the app's own light colours, not the camera's dark ones
  delete vars.colorScheme;
  return (
    <section aria-label={title} style={{ ...vars, colorScheme: theme.light ? 'light' : 'dark' }} className="studio-sheet sheet-in absolute inset-x-0 bottom-0 z-30 flex max-h-[78dvh] flex-col rounded-t-[28px] border border-line bg-panel text-ink shadow-2xl md:inset-y-3 md:left-auto md:right-3 md:max-h-none md:w-[380px] md:rounded-[28px] short:inset-y-2 short:left-auto short:right-[max(0.5rem,env(safe-area-inset-right))] short:max-h-none short:w-[360px] short:rounded-[28px]">
      <header className="flex items-center justify-between py-3 pl-5 pr-3">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Button kind="quiet" size="sm" icon={X} aria-label="Close" onClick={onClose} />
      </header>
      <div className="overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">{children}</div>
    </section>
  );
}

function ScriptPicker({ current, onPick }) {
  const scripts = useData(listScripts);
  if (!scripts) return null;
  return (
    <>
      <ul className="space-y-1">
        {scripts.map((s) => (
          <li key={s.id}>
            <button type="button" onClick={() => onPick(s.id)} aria-pressed={s.id === current} className="w-full rounded-xl px-3 py-2.5 text-left hover:bg-raised aria-pressed:bg-violet aria-pressed:text-onaccent">
              <span translate="no" className="block truncate font-semibold">{s.title}</span>
              <span className="num text-sm opacity-75">{s.words} words</span>
            </button>
          </li>
        ))}
      </ul>
      {!scripts.length && <p className="text-mute">You have no scripts yet.</p>}
      <Button className="mt-4 w-full" to="/write">Add your script</Button>
    </>
  );
}

function grabThumb(v) {
  try {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = Math.round((320 * v.videoHeight) / v.videoWidth);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.7);
  } catch {
    return null;
  }
}