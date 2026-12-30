import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Clapperboard, EllipsisVertical, FolderOpen, House, LogOut, ScrollText, Settings, Video } from 'lucide-react';
import { useApp } from '../state/app.jsx';
import { signOut } from '../modules/storage/firebase.js';
import { signOutLocal, useLocalAccount } from '../modules/storage/localAccounts.js';
import { signOutCloud } from '../modules/storage/cloud.js';
import Logo from './Logo.jsx';

// Where the back arrow goes from each page.
const PARENT = [[/^\/(write|upload|library)$/, '/script'], [/^\/editor\//, '/library'], [/^\/videos\/./, '/videos'], [/^\/.+/, '/']];

/**
 * The frame around every page except the camera: the logo, a back arrow, and a three-dot
 * menu that holds everything beyond the two main jobs, Script and Record.
 */
export default function Shell() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const home = pathname === '/';
  const back = PARENT.find(([re]) => re.test(pathname))?.[1] || '/';
  return (
    <div className="min-h-dvh bg-[var(--bg)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <header className="sticky top-0 z-30 border-b border-line/60 bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-2 px-3 pt-[env(safe-area-inset-top)] sm:px-5">
          {!home && (
            <button type="button" onClick={() => navigate(back)} aria-label="Back" className="grid size-11 shrink-0 place-items-center rounded-full text-ink transition-colors hover:bg-raised">
              <ArrowLeft size={22} aria-hidden />
            </button>
          )}
          <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label="Prompter9 home">
            <Logo className="logo size-10 shrink-0" />
            <span className="truncate text-xl font-bold [font-stretch:118%]">Prompter9</span>
          </Link>
          <nav aria-label="Main" className="ml-auto hidden items-center gap-1 sm:flex">
            <Tab to="/script" icon={ScrollText}>Script</Tab>
            <Tab to="/studio" icon={Video} record>Record</Tab>
          </nav>
          <MoreMenu className="max-sm:ml-auto" />
        </div>
      </header>
      <Outlet />
      <ScrollRestoration />
    </div>
  );
}

function Tab({ to, icon: Icon, children, record }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) => `flex h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors ${record ? 'bg-cue text-black hover:brightness-105' : isActive ? 'bg-violet text-onaccent' : 'text-ink hover:bg-raised'}`}
    >
      <Icon size={18} aria-hidden /> {children}
    </NavLink>
  );
}

/** Everything else lives behind the three dots. */
export function MoreMenu({ className = '', dark = false }) {
  const { user, ask, toast } = useApp();
  const local = useLocalAccount();
  const account = user || local;
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => !box.current?.contains(e.target) && setOpen(false);
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    addEventListener('pointerdown', away);
    addEventListener('keydown', esc);
    return () => {
      removeEventListener('pointerdown', away);
      removeEventListener('keydown', esc);
    };
  }, [open]);
  const logOut = async () => {
    setOpen(false);
    if (!(await ask({ title: 'Log out of Prompter9?', text: 'Sign in again with your email and password to carry on, on this or any other device.', action: 'Log out' }))) return;
    try {
      if (local) signOutLocal();
      if (user?.cloud) signOutCloud();
      else if (user) await signOut();
    } catch (e) {
      toast(e.message, { tone: 'error' });
    }
  };
  const item = 'flex h-12 w-full items-center gap-3 rounded-xl px-3 text-left font-medium text-ink transition-colors hover:bg-raised';
  return (
    <div ref={box} className={`relative ${className}`}>
      <button
        type="button" aria-label="More" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
        className={`grid size-11 place-items-center rounded-full transition-colors ${dark ? 'bg-black/45 text-white backdrop-blur hover:bg-black/65' : 'text-ink hover:bg-raised'}`}
      >
        <EllipsisVertical size={22} aria-hidden />
      </button>
      {open && (
        <div role="menu" className={`menu-in absolute right-0 z-50 w-64 rounded-2xl border border-line bg-panel p-2 text-ink shadow-[0_20px_60px_var(--shade)] ${dark ? 'bottom-14' : 'top-12'}`}>
          <Link role="menuitem" to="/" className={item}><House size={19} aria-hidden className="text-violet" />Home</Link>
          <Link role="menuitem" to="/script" className={item}><ScrollText size={19} aria-hidden className="text-violet" />Script</Link>
          <Link role="menuitem" to="/studio" className={item}><Video size={19} aria-hidden className="text-violet" />Record</Link>
          <Link role="menuitem" to="/library" className={item}><FolderOpen size={19} aria-hidden className="text-violet" />Stored files</Link>
          <Link role="menuitem" to="/videos" className={item}><Clapperboard size={19} aria-hidden className="text-violet" />My videos</Link>
          <Link role="menuitem" to="/settings" className={item}><Settings size={19} aria-hidden className="text-violet" />Settings</Link>
          {account && (
            <>
              <div className="my-1.5 border-t border-line" />
              <button type="button" role="menuitem" onClick={logOut} className={item}>
                <LogOut size={19} aria-hidden className="text-mute" />
                <span className="min-w-0"><span className="block">Log out</span>{(account.name || account.displayName || account.email) && <span className="block truncate text-xs font-normal text-mute">{account.email}</span>}</span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
