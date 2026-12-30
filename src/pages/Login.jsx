import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, Eye, EyeOff, Languages, LoaderCircle, ShieldCheck, Volume2, X } from 'lucide-react';
import { useAppLanguage } from '../components/LanguagePicker.jsx';
import { APP_LANGUAGES } from '../i18n/translate.js';
import { ENGLISH_NAMES, GREETINGS, RTL, greetingsFor } from '../i18n/greetings.js';
import Logo from '../components/Logo.jsx';
import { checkLocal, createLocal, resetLocal, signInLocal } from '../modules/storage/localAccounts.js';
import { checkCloud, cloudInfo, continueWithGoogle, createCloud, googleHandoff, resetCloud, signInCloud } from '../modules/storage/cloud.js';

// Accounts live on this site's server, so the same email and password (or the same Google
// account) open the same account on every phone and computer. If the site's storage is not
// connected, accounts are kept in this browser instead, so signing up still works.
const CLOUD = { signIn: signInCloud, create: createCloud, check: checkCloud, reset: resetCloud };
const DEVICE = { signIn: signInLocal, create: createLocal, check: checkLocal, reset: resetLocal };
let everywhere = false;
cloudInfo().then((i) => (everywhere = i.on));
const accounts = () => (everywhere ? CLOUD : DEVICE);

// The sign-in page, laid out like ChatGPT's and Claude's: one calm column in the middle of the
// screen, the logo on top, Continue with Google first, then email, and Terms and Privacy at the
// foot. The Prompter9 intro (picture and sound) still plays first, once per visit.

const INTRO = `${import.meta.env.BASE_URL}intro/prompter9-intro`;
const SEEN = 'prompter9-intro-seen';
const CARD_AT = 5.2; // seconds into the intro when the page appears (the sound has mostly faded)
const MIN_PASSWORD = 8;

const seenIntro = () => {
  try {
    return sessionStorage.getItem(SEEN) === '1';
  } catch {
    return false;
  }
};
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What Google's return left in the address: a sign-in note, or a message. */
function googleReturn() {
  const m = /[?&](google|google_error)=([^&]*)/.exec(location.hash);
  if (!m) return null;
  history.replaceState(null, '', `${location.pathname}${location.search}#/`); // the note never stays in the address
  return m[1] === 'google' ? { note: decodeURIComponent(m[2]) } : { error: decodeURIComponent(m[2]) };
}

export default function Login() {
  const [returned] = useState(googleReturn);
  // tap: waiting for a tap so the intro can play with sound; intro: playing; page: signing in
  const [phase, setPhase] = useState(() => (returned || seenIntro() || reducedMotion() ? 'page' : 'intro'));
  const [lang] = useAppLanguage();
  // The language comes first, the very first time, so everything after speaks it.
  const [picking, setPicking] = useState(() => {
    try {
      return !localStorage.getItem('prompter9-lang-chosen');
    } catch {
      return true;
    }
  });
  const g = greetingsFor(lang);

  return (
    <div className="login-page fixed inset-0 overflow-y-auto bg-[#FBFAFE] text-[#17122B]">
      {phase === 'page' && (
        <div className="login-fade flex min-h-full flex-col px-5 pb-6 pt-5 sm:px-8">
          <header className="flex items-center justify-between gap-3">
            <a href="/ai-teleprompter/" className="login-live flex items-center gap-2" translate="no" aria-label="About Prompter9">
              <Logo className="size-8" />
              <span className="text-base font-extrabold tracking-[0.08em]">PROMPTER9</span>
            </a>
            {!picking && <LanguageButton onClick={() => setPicking(true)} />}
          </header>
          <main className="mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center py-10">
            {picking ? <LanguageStep onDone={() => setPicking(false)} /> : <AuthFlow returned={returned} />}
          </main>
          <footer className="flex flex-col items-center gap-3 text-center">
            <p translate="no" className="text-sm font-medium text-[#6A3DF0]" dir={RTL.has(lang) ? 'rtl' : undefined}>{g.magic}</p>
            <nav aria-label="About Prompter9" className="flex flex-wrap items-center justify-center gap-x-1 text-[13px] text-[#6B6485]">
              {[['/terms/', 'Terms of Use'], ['/privacy/', 'Privacy Policy'], ['/faq/', 'Help'], ['/ai-teleprompter/', 'About']].map(([href, label], i) => (
                <span key={href} className="inline-flex items-center gap-x-1">
                  {i > 0 && <span aria-hidden className="text-[#C9C3DA]">|</span>}
                  <a href={href} className="rounded px-1 py-0.5 hover:text-[#17122B] hover:underline">{label}</a>
                </span>
              ))}
            </nav>
          </footer>
        </div>
      )}
      {phase !== 'page' && <Intro phase={phase} setPhase={setPhase} />}
    </div>
  );
}

/** The Prompter9 intro, full screen on black, once per visit. */
function Intro({ phase, setPhase }) {
  const video = useRef(null);
  const [leaving, setLeaving] = useState(false);
  const done = () => {
    try {
      sessionStorage.setItem(SEEN, '1');
    } catch {
      /* private mode */
    }
    setLeaving(true);
    setTimeout(() => setPhase('page'), 450);
  };
  useEffect(() => {
    const v = video.current;
    if (!v || phase !== 'intro') return undefined;
    v.muted = false;
    v.currentTime = 0;
    v.play().catch(() => setPhase('tap')); // most phones want a tap before sound
    const tick = () => v.currentTime >= CARD_AT && done();
    v.addEventListener('timeupdate', tick);
    v.addEventListener('ended', done);
    return () => {
      v.removeEventListener('timeupdate', tick);
      v.removeEventListener('ended', done);
    };
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  const begin = () => {
    const v = video.current;
    v.muted = false;
    v.currentTime = 0;
    setPhase('intro');
    v.play().catch(() => {
      v.muted = true; // still refused (rare): play silently rather than stall
      v.play().catch(done);
    });
  };
  return (
    <div className={`fixed inset-0 z-20 grid place-items-center bg-black text-white transition-opacity duration-500 ${leaving ? 'opacity-0' : ''}`}>
      <div className="relative w-[min(88vw,640px)] overflow-hidden mix-blend-screen" style={{ aspectRatio: '1157 / 392' }}>
        <video
          ref={video} playsInline preload="auto" aria-label="Prompter9" disablePictureInPicture poster={`${import.meta.env.BASE_URL}intro/prompter9-logo.jpg`}
          className="absolute max-w-none" style={{ width: '110.63%', left: '-5.19%', top: '-41.84%' }}
        >
          <source src={`${INTRO}.mp4`} type="video/mp4" />
          <source src={`${INTRO}.webm`} type="video/webm" />
        </video>
      </div>
      {phase === 'tap' && (
        <button type="button" onClick={begin} className="login-tap fixed inset-0 z-30 grid place-items-center bg-black" aria-label="Tap to begin">
          <span className="flex flex-col items-center gap-5">
            <span className="login-pulse grid size-24 place-items-center rounded-full">
              <Volume2 className="size-9 text-[#8ffd84]" aria-hidden />
            </span>
            <span className="text-lg font-semibold tracking-wide">Tap to begin</span>
          </span>
        </button>
      )}
      {phase === 'intro' && (
        <button type="button" onClick={done} className="fixed bottom-6 right-6 z-30 rounded-full border border-white/25 px-4 py-2 text-sm text-white/80 hover:bg-white/10">
          Skip
        </button>
      )}
    </div>
  );
}

function LanguageButton({ onClick }) {
  const [appLang] = useAppLanguage();
  const name = APP_LANGUAGES.find(([id]) => id === appLang)?.[1] || 'English';
  return (
    <button type="button" onClick={onClick} translate="no" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#E4E0F0] bg-white pl-3 pr-2 text-sm text-[#3D3656] hover:bg-[#F4F1FC]" aria-label={`Language: ${name}. Change`}>
      <Languages className="size-4 text-[#6A3DF0]" aria-hidden />{name}<ChevronDown className="size-4" aria-hidden />
    </button>
  );
}

const CHOOSE_LINE = ['en', 'ta', 'hi', 'te', 'ml', 'kn'].map((l) => GREETINGS[l].choose);

/** The language, the very first time. Each shown in its own script, with its English name. */
function LanguageStep({ onDone }) {
  const [lang, setLang] = useAppLanguage();
  const [picked, setPicked] = useState(lang || 'en');
  const choose = (id) => {
    setPicked(id);
    setLang(id);
  };
  const go = () => {
    try {
      localStorage.setItem('prompter9-lang-chosen', picked);
      localStorage.setItem('prompter9-lang-fresh', picked);
    } catch {
      /* private mode */
    }
    onDone();
  };
  const g = greetingsFor(picked);
  return (
    <section translate="no" aria-labelledby="lang-title" className="text-center">
      <h1 id="lang-title" className="text-[1.75rem] font-bold leading-tight" dir={RTL.has(picked) ? 'rtl' : undefined}>{g.choose}</h1>
      <p className="mt-2 text-sm text-[#6B6485]">{CHOOSE_LINE.filter((c) => c !== g.choose).slice(0, 3).join(' · ')}</p>
      <div role="radiogroup" aria-label="App language" className="mt-6 grid max-h-[48dvh] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
        {APP_LANGUAGES.map(([id, name]) => (
          <button
            key={id} type="button" role="radio" aria-checked={picked === id} onClick={() => choose(id)}
            className={`flex min-h-16 flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-colors ${picked === id ? 'border-[#6A3DF0] bg-[#EEE8FF]' : 'border-[#E4E0F0] bg-white hover:bg-[#F7F5FD]'}`}
          >
            <span className="text-lg font-semibold leading-tight">{name}</span>
            <span className="text-xs text-[#6B6485]">{ENGLISH_NAMES[id]}</span>
          </button>
        ))}
      </div>
      <PrimaryButton onClick={go} className="mt-6">{g.hello}!</PrimaryButton>
    </section>
  );
}

/**
 * Signing in, step by step like ChatGPT and Claude:
 *   start    Continue with Google, or an email
 *   password the password for that email
 *   up       a new account for that email (name, phone, password)
 *   forgot   email and phone number, then newpass: a new password
 */
function AuthFlow({ returned }) {
  const [appLang] = useAppLanguage();
  const g = greetingsFor(appLang);
  const [mode, setMode] = useState('start');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(returned?.note ? 'google' : '');
  const [error, setError] = useState(returned?.error || '');
  const [note, setNote] = useState('');
  const [resetNote, setResetNote] = useState(null); // { note, name } from a matching email and phone
  const choosing = mode === 'up' || mode === 'newpass';
  const rules = [
    [password.length >= MIN_PASSWORD, `At least ${MIN_PASSWORD} characters`],
    [/[A-Za-z]/.test(password) && /\d/.test(password), 'Letters and numbers'],
  ];
  const strength = Math.min(4, (password.length >= MIN_PASSWORD) + /[a-z]/.test(password) * 0.5 + /[A-Z]/.test(password) * 0.5 + /\d/.test(password) + /[^A-Za-z0-9]/.test(password) + (password.length >= 12));
  const strengthWord = ['Too short', 'Weak', 'Fair', 'Good', 'Strong'][Math.floor(strength)];
  const phoneDigits = phone.replace(/\D/g, '').slice(-10);

  // Back from Google: the note becomes this device's session, and the app opens.
  useEffect(() => {
    if (!returned?.note) return;
    everywhere = true;
    googleHandoff(returned.note).catch((e) => {
      setError(e.message);
      setBusy('');
    });
  }, [returned]);

  const go = (m, keep = {}) => {
    setMode(m);
    setError('');
    setNote(keep.note || '');
    setPassword('');
    setAgain('');
    setShow(false);
  };

  const withGoogle = async () => {
    setError('');
    setBusy('google');
    const info = await cloudInfo();
    if (!info.google) {
      setBusy('');
      setError(info.on ? 'Continue with Google is not switched on for this site yet. Sign in with your email for now.' : 'Continue with Google needs this site’s account storage, which is not connected yet. Sign in with your email for now.');
      return;
    }
    continueWithGoogle();
  };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setNote('');
    const mail = email.trim();
    const checkPassword = () => {
      if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters for the password.`);
      if (password !== again) throw new Error('The two passwords are not the same.');
    };
    setBusy('form');
    try {
      everywhere = (await cloudInfo()).on;
      if (mode === 'start') {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw new Error('Enter a valid email address.');
        go('password');
      } else if (mode === 'password') {
        if (!password) throw new Error('Enter your password.');
        await accounts().signIn(mail, password);
      } else if (mode === 'up') {
        if (username.trim().length < 2) throw new Error('Enter your name.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) throw new Error('Enter a valid email address.');
        if (phoneDigits.length !== 10) throw new Error('Enter a 10-digit phone number.');
        checkPassword();
        await accounts().create(username.trim(), mail, password, phoneDigits);
      } else if (mode === 'forgot') {
        if (!mail || phoneDigits.length !== 10) throw new Error('Enter your email and your 10-digit phone number.');
        setResetNote(await accounts().check(mail, phoneDigits));
        go('newpass');
      } else if (mode === 'newpass') {
        checkPassword();
        await accounts().reset(resetNote.note, password);
        setResetNote(null);
        go('password', { note: 'Your password is changed. Sign in with the new password.' });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  };

  const title = { start: 'Log in or sign up', password: 'Enter your password', up: 'Create your account', forgot: 'Forgot password', newpass: 'Choose a new password' }[mode];
  const lead = {
    start: 'Your stage is waiting. Sign in, or create your account in less than a minute.',
    password: 'Welcome back. Let’s pick up where you left off.',
    up: 'Join in less than a minute. Your story deserves to be heard.',
    forgot: 'Enter the email and phone number of your account.',
    newpass: resetNote?.name ? `Hi ${resetNote.name}, choose a password you have not used here before.` : 'Choose a password you have not used here before.',
  }[mode];
  const action = { start: 'Continue', password: 'Sign in', up: 'Create account', forgot: 'Continue', newpass: 'Save new password' }[mode];

  if (busy === 'google' && returned?.note && !error) {
    return (
      <div className="flex flex-col items-center gap-4 text-center" role="status">
        <LoaderCircle className="size-8 animate-spin text-[#6A3DF0]" aria-hidden />
        <p className="text-lg font-semibold">Signing you in with Google…</p>
      </div>
    );
  }

  return (
    <section aria-labelledby="login-title">
      {mode !== 'start' && (
        <button type="button" onClick={() => go(mode === 'newpass' || mode === 'forgot' ? 'password' : 'start')} className="mb-6 inline-flex items-center gap-1.5 text-sm text-[#6B6485] hover:text-[#17122B]">
          <ArrowLeft className="size-4" aria-hidden /> Back
        </button>
      )}
      <div className={mode === 'start' ? 'text-center' : ''}>
        {mode === 'start' && <p translate="no" className="text-lg font-semibold text-[#6A3DF0]" dir={RTL.has(appLang) ? 'rtl' : undefined}>{g.hello}!</p>}
        <h1 id="login-title" className="mt-1 text-[1.75rem] font-bold leading-tight tracking-[-0.01em]">{title}</h1>
        <p className="mt-2 text-[15px] leading-relaxed text-[#6B6485]">{lead}</p>
      </div>

      {mode === 'start' && (
        <>
          <button
            type="button" onClick={withGoogle} disabled={Boolean(busy)}
            className="mt-7 flex h-[52px] w-full items-center justify-center gap-3 rounded-full border border-[#DAD6E6] bg-white text-[15px] font-medium text-[#1F1F1F] transition-colors hover:bg-[#F7F5FD] disabled:opacity-70"
          >
            {busy === 'google' ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <GoogleMark />}
            Continue with Google
          </button>
          <div className="my-6 flex items-center gap-3 text-xs font-medium text-[#8A84A0]" role="separator">
            <span className="h-px flex-1 bg-[#E4E0F0]" /> OR <span className="h-px flex-1 bg-[#E4E0F0]" />
          </div>
        </>
      )}

      {mode === 'password' && (
        <div className="mt-6 flex items-center justify-between gap-3 rounded-xl border border-[#E4E0F0] bg-white px-4 py-3">
          <span className="min-w-0 truncate text-[15px]">{email.trim()}</span>
          <button type="button" onClick={() => go('start')} className="shrink-0 text-sm font-semibold text-[#6A3DF0] hover:underline">Edit</button>
        </div>
      )}
      {mode === 'newpass' && (
        <p className="mt-5 flex items-center gap-2 rounded-xl border border-[#BFE8C9] bg-[#EAF8EE] px-3 py-2 text-sm text-[#16653A]">
          <ShieldCheck className="size-4 shrink-0" aria-hidden /> Email and phone number confirmed.
        </p>
      )}

      <form onSubmit={submit} className={`space-y-3.5 ${mode === 'start' ? '' : 'mt-6'}`} noValidate>
        {mode === 'up' && <Field label="Your name" value={username} onChange={setUsername} autoComplete="name" maxLength={40} autoFocus />}
        {(mode === 'start' || mode === 'forgot' || mode === 'up') && <Field label="Email address" type="email" value={email} onChange={setEmail} autoComplete="email" inputMode="email" autoFocus={mode === 'forgot'} />}
        {(mode === 'up' || mode === 'forgot') && (
          <Field
            label="Phone number" type="tel" value={phone} onChange={(v) => setPhone(v.replace(/[^\d+\s-]/g, '').slice(0, 16))}
            autoComplete="tel-national" inputMode="tel" before={<span className="pl-4 text-[15px] text-[#6B6485]">+91</span>}
          />
        )}
        {(mode === 'password' || choosing) && (
          <Field
            label={mode === 'newpass' ? 'New password' : 'Password'} type={show ? 'text' : 'password'} value={password} onChange={setPassword}
            autoComplete={choosing ? 'new-password' : 'current-password'} minLength={MIN_PASSWORD} autoFocus={mode === 'password' || mode === 'newpass'}
            after={
              <button
                type="button" onClick={() => setShow((v) => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
                className="grid size-10 place-items-center rounded-full text-[#6B6485] hover:bg-[#F1EEFA] hover:text-[#17122B]"
              >
                {show ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
              </button>
            }
          />
        )}
        {mode === 'password' && (
          <div className="flex justify-end">
            <button type="button" onClick={() => go('forgot')} className="text-sm font-medium text-[#6A3DF0] hover:underline">Forgot password?</button>
          </div>
        )}
        {choosing && (
          <>
            <div aria-live="polite">
              <div className="flex gap-1.5" aria-hidden>
                {[0, 1, 2, 3].map((i) => (
                  <span key={i} className={`h-1.5 flex-1 rounded-full transition-colors ${strength > i ? ['bg-red-400', 'bg-amber-400', 'bg-lime-400', 'bg-[#3ddc5a]'][Math.min(3, Math.floor(strength) - 1)] : 'bg-[#E4E0F0]'}`} />
                ))}
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
                <span className="flex flex-wrap gap-x-4 gap-y-1">
                  {rules.map(([ok, text]) => (
                    <span key={text} className={`inline-flex items-center gap-1 ${ok ? 'text-[#6A3DF0]' : 'text-[#6B6485]'}`}>
                      {ok ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />} {text}
                    </span>
                  ))}
                </span>
                {password && <span className="text-[#6B6485]">{strengthWord}</span>}
              </div>
            </div>
            <Field label="Type the password again" type={show ? 'text' : 'password'} value={again} onChange={setAgain} autoComplete="new-password" bad={again && again !== password} />
          </>
        )}

        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        {note && <p role="status" className="rounded-xl border border-[#BFE8C9] bg-[#EAF8EE] px-3 py-2 text-sm text-[#16653A]">{note}</p>}

        <PrimaryButton type="submit" busy={busy === 'form'}>{action}</PrimaryButton>
      </form>

      {mode === 'start' && (
        <p className="mt-6 text-center text-sm text-[#6B6485]">
          Don’t have an account? <button type="button" onClick={() => go('up')} className="font-semibold text-[#6A3DF0] hover:underline">Create account</button>
        </p>
      )}
      {mode === 'password' && (
        <p className="mt-6 text-center text-sm text-[#6B6485]">
          New to Prompter9? <button type="button" onClick={() => go('up')} className="font-semibold text-[#6A3DF0] hover:underline">Create an account</button>
        </p>
      )}
      {mode === 'up' && (
        <p className="mt-6 text-center text-sm text-[#6B6485]">
          Already have an account? <button type="button" onClick={() => go(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? 'password' : 'start')} className="font-semibold text-[#6A3DF0] hover:underline">Sign in</button>
        </p>
      )}
      <p className="mt-8 text-center text-xs leading-relaxed text-[#8A84A0]">
        {mode === 'up' ? 'Your phone number is used only to confirm it is you if you forget your password.' : 'Your scripts, settings and cloud videos follow your account to every device you sign in on.'}
      </p>
      {mode === 'start' && (
        <p className="mt-3 text-center text-xs leading-relaxed text-[#8A84A0]">
          By continuing, you agree to the <a href="/terms/" className="underline hover:text-[#17122B]">Terms of Use</a> and the <a href="/privacy/" className="underline hover:text-[#17122B]">Privacy Policy</a>.
        </p>
      )}
    </section>
  );
}

function PrimaryButton({ children, busy, className = '', type = 'button', ...rest }) {
  return (
    <button type={type} disabled={busy} className={`flex h-12 w-full items-center justify-center gap-2 rounded-full bg-[#17122B] text-[15px] font-semibold text-white transition-colors hover:bg-[#2B2346] disabled:opacity-70 ${className}`} {...rest}>
      {busy && <LoaderCircle className="size-5 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/** Google's own "G", in its four colours, as Google asks sign-in buttons to show it. */
function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-5" aria-hidden>
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

function Field({ label, value, onChange, before, after, bad, type = 'text', ...rest }) {
  const id = `login-${label.replace(/\W+/g, '-').toLowerCase()}`;
  return (
    <div className={`login-field group relative flex items-center rounded-xl border bg-white transition-colors focus-within:border-[#6A3DF0] focus-within:ring-2 focus-within:ring-[#6A3DF0]/15 ${bad ? 'border-red-400' : 'border-[#DAD6E6]'}`}>
      {before}
      <div className="relative min-w-0 flex-1">
        <input
          id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder=" "
          className="peer h-14 w-full bg-transparent px-4 pb-1.5 pt-5 text-[15px] text-[#17122B] outline-none"
          {...rest}
        />
        <label htmlFor={id} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-[15px] text-[#6B6485] transition-all peer-focus:top-3.5 peer-focus:text-xs peer-focus:text-[#6A3DF0] peer-[:not(:placeholder-shown)]:top-3.5 peer-[:not(:placeholder-shown)]:text-xs">
          {label}
        </label>
      </div>
      {after && <div className="mr-1.5">{after}</div>}
    </div>
  );
}
