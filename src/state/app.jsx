import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { changed, kvGet, kvSet, onChange, settingsKey } from '../modules/storage/db.js';
import { adoptDeviceAccount, claimOldWork, setOwner } from '../modules/storage/repo.js';
import { localAccount, signOutLocal, useLocalAccount } from '../modules/storage/localAccounts.js';
import { cloudOn, cloudSdk, useCloudAccount } from '../modules/storage/cloud.js';
import { cloudMessage, firebaseReady, watchUser } from '../modules/storage/firebase.js';
import { startSync, stopSync } from '../modules/storage/sync.js';
import { DEFAULT_LOOK } from '../modules/prompter/look.js';
import { DEFAULT_BG, applyTheme, makeTheme } from '../modules/theme.js';
import { VOICE_FOR } from '../i18n/translate.js';

const SMALL_SCREEN = Math.min(screen.width, screen.height) < 600 ? { fontSize: 32, textWidth: 88 } : {};

const DEFAULTS = {
  look: {},
  camera: { facing: 'user', deviceId: '', micId: '', res: '720', fps: 30, cleanAudio: true, fill: true, calibrate: true },
  voice: { lang: 'en-IN', commands: false, device: 'auto' },
  cloudBackup: true, // every recording is kept in the account, so it shows on the user's other devices
  appLang: 'en',
  themeColor: DEFAULT_BG,
  background: false,
  askMode: true, // ask Manual, Timed or AI Auto Sync each time recording starts
  guide: 'first', // tips on each screen: 'first' time only, 'always', or 'off'
  guideSeen: {},
  whisper: 'auto', // 'auto': check every word with Whisper after each take when the site has it; 'off'
  frame9: { log: [] }, // [[takeId, time, score out of 9], …]: the daily Frame9 history
  ui: 4,
};
// Version 4 of the app opens on the new aqua background, once; after that the user's own choice stays.
const upgrade = (s) => (s && s.ui !== 4 ? { ...s, ui: 4, themeColor: DEFAULT_BG, background: s.ui === 3 ? s.background : false } : s);
const merge = (raw) => {
  const s = upgrade(raw);
  return { ...DEFAULTS, ...s, look: { ...s?.look }, camera: { ...DEFAULTS.camera, ...s?.camera }, voice: { ...DEFAULTS.voice, ...s?.voice } };
};

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [settings, setSettings] = useState(null);
  const [user, setUser] = useState(firebaseReady ? undefined : null); // undefined while checking
  const [sync, setSync] = useState({ state: 'off' });
  const [toasts, setToasts] = useState([]);
  const [question, setQuestion] = useState(null);

  // Each account has its own settings; switching accounts loads the other person's.
  useEffect(() => {
    // The language chosen on the sign-in screen becomes the account's language, the moment
    // that account's own settings arrive.
    const withChosenLanguage = (s) => {
      const key = settingsKey();
      try {
        const fresh = localStorage.getItem('prompter9-lang-fresh');
        if (!fresh || key === settingsKey(null)) return s;
        localStorage.removeItem('prompter9-lang-fresh');
        const next = { ...s, appLang: fresh, voice: { ...s.voice, lang: VOICE_FOR[fresh] || s.voice?.lang } };
        kvSet(key, next).catch(() => {});
        return next;
      } catch {
        return s;
      }
    };
    const load = () => kvGet(settingsKey(), null).then((s) => setSettings(withChosenLanguage(merge(s))), () => setSettings(merge(null)));
    load();
    return onChange((what) => (what === 'settings-pulled' || what === 'owner') && load());
  }, []);

  // Accounts in this app's own cloud: the same email and password open them on any device.
  const cloud = useCloudAccount();
  // Accounts kept on this device only (used when the site's cloud is not connected).
  const local = useLocalAccount();

  useEffect(() => {
    if (firebaseReady) return undefined;
    if (cloud) {
      setOwner(cloud.uid);
      setUser({ uid: cloud.uid, email: cloud.email, name: cloud.name, cloud: true });
      let live = true;
      claimOldWork(cloud.uid)
        .then(() => adoptDeviceAccount(cloud.email, cloud.uid))
        .catch(() => {})
        .then(() => live && startSync(cloud.uid, setSync, cloudSdk))
        .catch(() => {});
      return () => {
        live = false;
        stopSync();
        setSync({ state: 'off' });
      };
    }
    setUser(null);
    setOwner(local?.uid);
    // Once the site's cloud is connected, device-only sign-ins end; the next sign-in makes the
    // account work on every device (and brings this device's work along).
    if (local) cloudOn().then((on) => on && localAccount() && signOutLocal());
    if (local) claimOldWork(local.uid).catch(() => {});
    return undefined;
  }, [cloud?.uid, local]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!firebaseReady) return undefined;
    let stop;
    let gone = false;
    watchUser((u) => {
      setOwner(u?.uid);
      setUser(u ? { uid: u.uid, email: u.email, name: u.displayName } : null);
      if (u) claimOldWork(u.uid).catch(() => {}).then(() => startSync(u.uid, setSync)).catch(() => {});
      else {
        stopSync();
        setSync({ state: 'off' });
      }
    }).then((fn) => (gone ? fn() : (stop = fn)), () => setUser(null));
    return () => {
      gone = true;
      stop?.();
      stopSync();
    };
  }, []);

  const pending = useRef();
  const updateSettings = useCallback((section, patch) => {
    setSettings((s) => {
      const next = { ...s, [section]: typeof patch === 'object' ? { ...s[section], ...patch } : patch, updatedAt: Date.now() };
      const key = settingsKey(); // saved for the account that made the change
      clearTimeout(pending.current);
      pending.current = setTimeout(() => kvSet(key, next).then(() => changed('settings')), 250);
      return next;
    });
  }, []);

  const toast = useCallback((text, options = {}) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-2), { id, text, ...options }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), options.tone === 'error' ? 8000 : 4000);
  }, []);
  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  /** Asks a question in a dialog. Resolves to true, false, or the typed text. */
  const ask = useCallback((q) => new Promise((resolve) => setQuestion({ ...q, resolve })), []);

  const theme = useMemo(() => makeTheme(settings?.themeColor), [settings?.themeColor]);
  useEffect(() => applyTheme(theme), [theme]);

  const value = useMemo(
    () => ({
      settings, updateSettings, theme, user, sync, toasts, toast, dismiss, ask, question, setQuestion,
      syncError: sync.state === 'error' ? cloudMessage(sync.error) : null,
      defaultLook: { ...DEFAULT_LOOK, ...SMALL_SCREEN, ...settings?.look },
    }),
    [settings, updateSettings, theme, user, sync, toasts, toast, dismiss, ask, question],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Loads data and reloads it whenever local data changes. `undefined` means still loading. */
export function useData(load, deps = []) {
  const [data, setData] = useState(undefined);
  useEffect(() => {
    let live = true;
    const run = () => Promise.resolve(load()).then((d) => live && setData(d), (e) => { console.error(e); if (live) setData(null); });
    run();
    const off = onChange((what) => what !== 'settings' && run());
    return () => {
      live = false;
      off();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return data;
}

/** The latest value, readable from timers and frame loops. */
export function useLatest(value) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}