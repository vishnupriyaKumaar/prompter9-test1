import { useEffect, useState } from 'react';
import { Pipette, RotateCcw } from 'lucide-react';
import { useApp } from '../state/app.jsx';
import { DEFAULT_BG, PRESETS, makeTheme } from '../modules/theme.js';
import Logo from './Logo.jsx';
import { Button } from './ui.jsx';

function Tile({ color, name, active, onPick }) {
  const t = makeTheme(color);
  return (
    <button
      type="button" onClick={() => onPick(color)} aria-pressed={active} title={name}
      className={`group relative flex h-20 flex-col justify-between overflow-hidden rounded-xl border p-2 text-left transition-transform hover:-translate-y-0.5 ${active ? 'border-transparent ring-3 ring-violet' : 'border-line'}`}
      style={{ background: t.bg, '--logo-a': t.logoA, '--logo-b': t.logoB }}
    >
      <Logo className="absolute -right-3 -top-3 size-14 opacity-90" />
      <span className="flex gap-1">
        <i className="h-2.5 w-6 rounded-full" style={{ background: t.violet }} />
        <i className="h-2.5 w-3 rounded-full" style={{ background: t.cue }} />
      </span>
      <span className="truncate text-xs font-semibold" style={{ color: t.ink }}>{name}</span>
    </button>
  );
}

/** Any background colour; the rest of the palette, the logo and the app icon follow it. */
export default function ThemePicker() {
  const { settings, updateSettings } = useApp();
  const value = settings.themeColor || DEFAULT_BG;
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const pick = (c) => updateSettings('themeColor', c.toUpperCase());
  const typed = (v) => {
    setText(v);
    const c = v.trim().startsWith('#') ? v.trim() : `#${v.trim()}`;
    if (/^#[0-9a-f]{6}$/i.test(c)) pick(c);
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {PRESETS.map(([c, name]) => <Tile key={c} color={c} name={name} active={value === c} onPick={pick} />)}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="relative flex h-11 cursor-pointer items-center gap-2 rounded-lg border border-line bg-raised px-3 font-medium">
          <span className="size-6 rounded-md border border-line" style={{ background: value }} />
          <Pipette size={17} aria-hidden /> Any colour
          <input type="color" value={value.toLowerCase()} onChange={(e) => pick(e.target.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
        </label>
        <label className="text-sm">
          Colour code
          <input className="field num mt-1.5 !w-32 uppercase" value={text} maxLength={7} onChange={(e) => typed(e.target.value)} spellCheck={false} />
        </label>
        {value !== DEFAULT_BG && <Button kind="quiet" icon={RotateCcw} onClick={() => pick(DEFAULT_BG)}>Original colours</Button>}
      </div>
    </div>
  );
}
