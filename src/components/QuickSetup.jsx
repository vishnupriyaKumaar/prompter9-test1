// The few choices people make before recording: where the script sits, how big the text is,
// how many lines the top band holds, and the speed. Moving a slider shows a see-through preview,
// so you can judge the size and the screen area while the settings stay visible underneath.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Slider } from './ui.jsx';
import { fontCss, topBandHeight } from '../modules/prompter/look.js';
import { WPM_MAX, WPM_MIN } from '../modules/scripts/text.js';

const SAMPLE = 'Good morning, everyone. Thank you for being here today. Look into the lens and speak at your own pace. The words follow you, line by line, until the very end.';

/** Over the video, or in a black band at the top with the video below. */
export function LayoutChoice({ look, set }) {
  const option = (id, title, text) => (
    <button
      type="button" aria-pressed={look.layout === id} onClick={() => set({ layout: id })}
      className="flex items-center gap-3 rounded-2xl border-2 border-line bg-panel p-3 text-left transition-colors aria-pressed:border-violet aria-pressed:bg-violet/8"
    >
      <PhoneIcon kind={id} />
      <span className="min-w-0">
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-mute">{text}</span>
      </span>
    </button>
  );
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Where the script shows</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {option('over', 'Over the video', 'Text floats on the camera picture.')}
        {option('top', 'Top of the screen', `${Math.max(6, look.topLines)} lines on black, close to the camera.`)}
      </div>
    </fieldset>
  );
}

function PhoneIcon({ kind }) {
  return (
    <svg width="38" height="60" viewBox="0 0 38 60" aria-hidden className="shrink-0">
      <rect x="1" y="1" width="36" height="58" rx="7" fill="#C9C2DE" stroke="#1A1430" strokeWidth="2" />
      <circle cx="19" cy="31" r="7" fill="#8C85A8" />
      <path d="M8 52c2-7 6-10 11-10s9 3 11 10z" fill="#8C85A8" />
      {kind === 'top' ? (
        <>
          <rect x="2" y="2" width="34" height="18" rx="6" fill="#111" />
          {[7, 11, 15].map((y) => <rect key={y} x="7" y={y} width={y === 11 ? 24 : 20} height="2" rx="1" fill="#FFD32A" opacity={y === 11 ? 1 : 0.7} />)}
        </>
      ) : (
        [12, 17, 22].map((y) => <rect key={y} x="7" y={y} width={y === 17 ? 24 : 20} height="2.4" rx="1.2" fill="#fff" stroke="#1A1430" strokeWidth="0.4" />)
      )}
    </svg>
  );
}

/** Shows the preview while a slider moves, and a moment after. */
function usePeek() {
  const [on, setOn] = useState(false);
  const timer = useRef(null);
  const poke = () => {
    setOn(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOn(false), 1400);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return [on, poke];
}

export function TextSizeControl({ look, set }) {
  const [on, poke] = usePeek();
  return (
    <div onPointerDown={poke}>
      <Slider label="Text size" value={look.fontSize} min={18} max={96} unit=" px" onChange={(fontSize) => { set({ fontSize }); poke(); }} />
      {on && <LivePreview look={look} kind="size" />}
    </div>
  );
}

export function TopLinesControl({ look, set }) {
  const [on, poke] = usePeek();
  return (
    <div onPointerDown={poke}>
      <Slider label="Lines in the top area" value={Math.max(6, look.topLines)} min={6} max={9} format={(v) => `${v} lines`} onChange={(topLines) => { set({ topLines }); poke(); }} />
      <p className="mt-1 text-sm text-mute">The black area holds this many lines; your video fills the rest of the screen below it.</p>
      {on && <LivePreview look={look} kind="top" />}
    </div>
  );
}

const AREAS = [
  ['top', 'Top', 'Close to the camera'],
  ['middle', 'Middle', 'Centre of the screen'],
  ['bottom', 'Bottom', 'Above the buttons'],
  ['full', 'Whole screen', 'Uses all the space'],
];

/** Where the text sits over the video. The line being read and the next five always fit. */
export function TextAreaControl({ look, set }) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">Where the text sits</legend>
      <div role="radiogroup" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {AREAS.map(([id, title, text]) => {
          const on = (look.position || 'full') === id;
          return (
            <button
              key={id} type="button" role="radio" aria-checked={on} onClick={() => set({ position: id })}
              className={`flex items-center gap-2.5 rounded-2xl border p-2.5 text-left transition-colors ${on ? 'border-violet bg-[#F1ECFF]' : 'border-line bg-panel hover:bg-raised'}`}
            >
              <AreaIcon area={id} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{title}</span>
                <span className="block text-xs leading-tight text-mute">{text}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-sm text-mute">Wherever you put it, the line you are reading and the next five lines stay on screen.</p>
    </fieldset>
  );
}

function AreaIcon({ area }) {
  const [a, b] = { top: [4, 24], middle: [18, 38], bottom: [32, 52], full: [6, 52] }[area];
  const rows = [];
  for (let y = a + 3; y < b - 1; y += 5) rows.push(y);
  return (
    <svg width="26" height="44" viewBox="0 0 38 60" aria-hidden className="shrink-0">
      <rect x="1" y="1" width="36" height="58" rx="7" fill="#C9C2DE" stroke="#1A1430" strokeWidth="2" />
      <rect x="4" y={a} width="30" height={b - a} rx="3" fill="#6A3DF0" opacity="0.22" />
      {rows.map((y, i) => <rect key={y} x="8" y={y} width={i === 0 ? 22 : 18} height="2.4" rx="1.2" fill={i === 0 ? '#FFD32A' : '#fff'} stroke="#1A1430" strokeWidth="0.4" />)}
    </svg>
  );
}

export function SpeedControl({ look, set }) {
  return <Slider label="Speed" value={look.wpm} min={WPM_MIN} max={WPM_MAX} unit=" words a minute" onChange={(wpm) => set({ wpm })} />;
}

/**
 * A see-through picture of the recording screen.
 * On a phone it covers the real screen at real size; on a computer it shows a phone at the side.
 */
export function LivePreview({ look, kind }) {
  const phone = typeof window !== 'undefined' && window.innerWidth < 640;
  const W = phone ? window.innerWidth : 300;
  const H = phone ? window.innerHeight : 560;
  const k = phone ? 1 : Math.min(1, 300 / 390); // a computer shows a 390-wide phone at 300 px
  const size = look.fontSize * k;
  const band = Math.min(H * 0.62, topBandHeight(look, 9999) * k);
  const top = look.layout === 'top' || kind === 'top';
  const text = (
    <p
      style={{ fontFamily: fontCss(look.fontFamily), fontSize: size, lineHeight: look.lineSpacing, fontWeight: look.bold ? 700 : 500, color: top ? '#fff' : look.color, textShadow: top ? 'none' : '0 1px 3px rgba(0,0,0,.8)' }}
      className={`px-[6%] ${look.align === 'left' ? 'text-left' : 'text-center'}`}
    >
      {SAMPLE.split(' ').map((w, i) => <span key={i} style={{ color: i >= 4 && i < 10 && look.highlight ? look.highlightColor : undefined }}>{w} </span>)}
    </p>
  );
  const body = (
    <div
      aria-hidden
      className={`pointer-events-none fixed z-[60] overflow-hidden fade-in ${phone ? 'inset-0' : 'right-6 top-1/2 -translate-y-1/2 rounded-[34px] border-[6px] border-black/80 shadow-2xl'}`}
      style={{ width: W, height: H }}
    >
      {/* the camera picture, see-through so the settings show beneath */}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(60,50,90,.55),rgba(30,25,45,.6))]" />
      <svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet" className="absolute inset-x-0 bottom-0 h-[62%] w-full opacity-35">
        <circle cx="50" cy="44" r="17" fill="#d8d2ea" />
        <path d="M14 100c4-26 18-38 36-38s32 12 36 38z" fill="#d8d2ea" />
      </svg>
      {top ? (
        <>
          <div className="absolute inset-x-0 top-0 overflow-hidden bg-black/92" style={{ height: band }}>
            <div className="pt-[0.45em]" style={{ fontSize: size }}>{text}</div>
          </div>
          <div className="absolute inset-x-3 bottom-3 rounded-2xl border-2 border-dashed border-white/80" style={{ top: band + 12 }}>
            <span className="absolute left-3 top-3 rounded-full bg-black/60 px-3 py-1 text-sm font-semibold text-white">Your video</span>
          </div>
          <span className="absolute right-3 rounded-full bg-cue px-3 py-1 text-xs font-bold text-black" style={{ top: Math.max(4, band - 30) }}>{Math.max(6, look.topLines)} lines</span>
        </>
      ) : (
        <div className="absolute inset-x-0 top-[8%]">{text}</div>
      )}
    </div>
  );
  return createPortal(body, document.body);
}
