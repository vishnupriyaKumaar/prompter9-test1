import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ChartLine, ChevronRight, ScrollText, Sparkles, Video } from 'lucide-react';
import { overall } from '../modules/recording/frame9.js';
import { friendlyName } from '../modules/name.js';
import { Change } from '../components/FeedbackPopup.jsx';
import { useApp } from '../state/app.jsx';
import { useLocalAccount } from '../modules/storage/localAccounts.js';
import { RTL, greetingsFor } from '../i18n/greetings.js';
import Guide from '../components/Guide.jsx';

/** Two jobs, two big buttons, and a warm hello in the language you chose. */
export default function Home() {
  const { user, settings } = useApp();
  const local = useLocalAccount();
  const name = friendlyName(user?.name || user?.displayName || local?.name || local?.displayName || user?.email || local?.email);
  const g = greetingsFor(settings.appLang);
  useEffect(() => {
    document.title = 'Prompter9';
  }, []);
  return (
    <main className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-5xl flex-col px-4 pb-8 pt-8 sm:px-6 sm:pt-14">
      <Frame9Button log={settings.frame9?.log} />
      <div translate="no" dir={RTL.has(settings.appLang) ? 'rtl' : undefined} className="mt-5">
        <h1 className="text-[clamp(2.1rem,1.4rem+3vw,3.4rem)] font-bold leading-[1.08]">
          {g.hello}{name ? ` ${name}` : ''}! <span className="wave" aria-hidden>👋</span>
        </h1>
        <p className="mt-2 text-[clamp(1.15rem,1rem+0.6vw,1.45rem)] font-semibold text-violet">{g.welcome}</p>
        <p className="mt-2 max-w-2xl text-lg leading-relaxed text-mute">{g.line}</p>
      </div>
      <div className="mt-8 grid gap-4 sm:mt-10 sm:grid-cols-2 sm:gap-5">
        <Big id="home-script" to="/script" icon={ScrollText} title="Script" text="Your words, ready when you are." tone="script" />
        <Big id="home-record" to="/studio" icon={Video} title="Record" text="Lights, camera, you." tone="record" />
      </div>
      <p translate="no" className="mt-auto flex items-center justify-center gap-2 pt-12 text-center text-lg font-semibold text-violet">
        <Sparkles size={20} aria-hidden /> {g.magic}
      </p>
      <Guide page="home" />
    </main>
  );
}

function Big({ id, to, icon: Icon, title, text, tone }) {
  const record = tone === 'record';
  return (
    <Link
      id={id} to={to}
      className={`group relative flex min-h-44 flex-col justify-between overflow-hidden rounded-[28px] p-6 transition-transform active:scale-[0.99] sm:min-h-60 sm:p-8 ${record ? 'bg-cue text-black' : 'bg-violet text-onaccent'}`}
    >
      <span aria-hidden className={`absolute -right-10 -top-10 size-48 rounded-full ${record ? 'bg-white/35' : 'bg-white/12'}`} />
      <span aria-hidden className={`absolute -bottom-16 right-14 size-40 rounded-full ${record ? 'bg-black/5' : 'bg-black/10'}`} />
      <span className={`relative grid size-14 place-items-center rounded-2xl ${record ? 'bg-black text-cue' : 'bg-white text-violet'}`}>
        <Icon size={28} aria-hidden />
      </span>
      <span className="relative mt-8 flex items-end justify-between gap-4">
        <span>
          <span className="block text-3xl font-bold [font-stretch:118%] sm:text-4xl">{title}</span>
          <span className={`mt-1 block text-base ${record ? 'text-black/70' : 'text-white/80'}`}>{text}</span>
        </span>
        <ChevronRight size={30} aria-hidden className="shrink-0 transition-transform group-hover:translate-x-1" />
      </span>
    </Link>
  );
}

/** Your overall Frame9: the average of your daily scores, with the change since the day before. */
function Frame9Button({ log }) {
  const o = overall(log);
  return (
    <Link
      id="home-frame9" to="/frame9"
      className="group flex w-full items-center gap-3 self-start rounded-2xl border border-line bg-panel px-4 py-3 shadow-[0_6px_20px_-12px_var(--shade)] transition-colors hover:border-violet sm:w-auto"
      aria-label={o ? `Frame9 ${o.score} out of 9. See your daily scores` : 'Frame9. See your daily scores'}
    >
      <span className="grid size-10 place-items-center rounded-xl bg-violet text-onaccent"><ChartLine size={20} aria-hidden /></span>
      <span className="min-w-0">
        <span className="block text-xs font-bold tracking-wide text-violet" translate="no">Frame9</span>
        {o ? (
          <span className="num flex items-baseline gap-2">
            <b className="text-2xl font-black leading-none">{o.score.toFixed(1)}<span className="text-sm font-semibold text-mute">/9</span></b>
            <Change value={o.change} />
          </span>
        ) : (
          <span className="block text-sm text-mute">Your first score is one take away</span>
        )}
      </span>
      <ChevronRight size={20} className="ml-auto text-mute transition-transform group-hover:translate-x-0.5 sm:ml-2" aria-hidden />
    </Link>
  );
}

