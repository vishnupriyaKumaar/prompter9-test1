// Friendly tips that walk people through each part of the app.
// Each page has a few tips, each pointing at one thing on screen with a soft spotlight.
// By default they appear only for an account that was just created, once on each page. With
// Settings › Tips and guidance › "Show tips every time" on, they appear every time.
import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Lightbulb, X } from 'lucide-react';
import { useApp } from '../state/app.jsx';
import { currentOwner } from '../modules/storage/db.js';
import { tourSeen, tourWants } from '../modules/storage/tour.js';

export const TIPS = {
  frame9: [
    { target: 'frame9-range', title: 'Pick your days', text: 'Choose a From and To date to see how your Frame9 moved. Every small rise is real progress.' },
  ],
  home: [
    { target: 'home-script', title: 'Your words live here', text: 'Every great talk begins with a few honest lines. Write them, upload them, and keep them safe right here.' },
    { target: 'home-record', title: 'This is your stage', text: 'Whenever you’re ready to shine, tap here. Your camera, your script and you, together.' },
    { target: 'home-frame9', title: 'Watch yourself grow', text: 'Every take earns a Frame9 score out of 9. Tap here to see your days rise on a graph.' },
  ],
  script: [
    { target: 'script-add', title: 'Start with a blank page', text: 'Type or paste what’s in your heart. We’ll turn it into a script you can read with ease.' },
    { target: 'script-stored', title: 'Your collection', text: 'Every script you save waits here, sorted into folders, ready for your next take.' },
  ],
  write: [
    { target: 'editor-box', title: 'Pour it out', text: 'Write the way you speak. Leave a blank line between ideas: each becomes a section with its own feedback.' },
    { target: 'editor-setup', title: 'Make it feel right', text: 'Choose where your words appear and how big they are. Move a slider and you’ll see it live.' },
    { target: 'editor-record', title: 'When you’re ready', text: 'Save it for later, or start recording now. No pressure: you can always retake.' },
  ],
  upload: [{ target: 'upload-drop', title: 'Bring what you’ve already written', text: 'Drop a PDF, Word or text file here. Your words stay exactly as you wrote them.' }],
  library: [{ target: 'library-folders', title: 'Keep things tidy', text: 'Make a folder for each event or client, then move scripts in with one tap.' }],
  studio: [
    { target: 'studio-record', title: 'Your moment', text: 'Press here, choose how the text should move, and speak from the heart. The words keep pace with you.', dark: true },
    { target: 'studio-more', title: 'Make it yours', text: 'Text size, colours and camera settings live behind these dots.', dark: true },
  ],
  videos: [{ target: 'videos-list', title: 'Every take, kept safe', text: 'Your recordings live here. Open one to watch it, trim it, see how it went and download it.' }],
  preview: [{ target: 'preview-feedback', title: 'How did it go?', text: 'Tap Feedback any time to see which sections shone and which words need a little love.' }],
  settings: [{ target: null, title: 'Make Prompter9 feel like yours', text: 'Open any section to change it. Everything saves by itself.' }],
};

const rectOf = (id) => {
  const el = id && document.getElementById(id);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width && r.height ? r : null;
};

export default function Guide({ page }) {
  const { settings } = useApp();
  const tips = TIPS[page] || [];
  const mode = settings.guide || 'first';
  const [step, setStep] = useState(-1);
  const [box, setBox] = useState(null);

  useEffect(() => {
    setStep(-1);
    if (!tips.length || mode === 'off') return undefined;
    // "Show tips every time" on: always. Off: only for an account that was just created.
    const t = setTimeout(() => {
      if (mode === 'always' || tourWants(currentOwner(), page)) setStep(0);
    }, 900);
    return () => clearTimeout(t);
  }, [page, mode]); // eslint-disable-line react-hooks/exhaustive-deps

  const tip = step >= 0 ? tips[step] : null;
  const place = useCallback(() => setBox(tip ? rectOf(tip.target) : null), [tip]);
  useLayoutEffect(() => {
    if (!tip) return undefined;
    document.getElementById(tip.target)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const t = setTimeout(place, 350);
    place();
    addEventListener('resize', place);
    addEventListener('scroll', place, true);
    return () => {
      clearTimeout(t);
      removeEventListener('resize', place);
      removeEventListener('scroll', place, true);
    };
  }, [tip, place]);

  const done = () => {
    setStep(-1);
    tourSeen(currentOwner(), page);
  };
  if (!tip) return null;
  const last = step === tips.length - 1;
  const W = Math.min(340, window.innerWidth - 24);
  const H = window.innerHeight;
  // Below the thing it points at if there is room, otherwise above it, otherwise in the middle.
  let top = H / 2 - 110;
  let arrow = null;
  let left = (window.innerWidth - W) / 2;
  if (box) {
    const below = box.bottom + 14;
    const above = box.top - 14;
    // The side with more room, so long tips (Tamil, Malayalam…) fit without scrolling.
    if (H - below >= above || H - below > 300) {
      top = below;
      arrow = 'up';
    } else {
      top = 12;
      arrow = 'down';
    }
    left = Math.max(12, Math.min(window.innerWidth - W - 12, box.left + box.width / 2 - W / 2));
  }
  const arrowX = box ? Math.max(20, Math.min(W - 20, box.left + box.width / 2 - left)) : 0;

  return createPortal(
    <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="false" aria-labelledby="guide-title">
      {box ? (
        <div
          aria-hidden className="pointer-events-none fixed rounded-[22px] transition-all duration-300"
          style={{ left: box.left - 6, top: box.top - 6, width: box.width + 12, height: box.height + 12, boxShadow: '0 0 0 3px #FFC21A, 0 0 0 9999px rgba(26,20,48,.42)' }}
        />
      ) : (
        <div aria-hidden className="pointer-events-none fixed inset-0 bg-[rgba(26,20,48,.42)]" />
      )}
      <div className="absolute inset-0" onClick={done} aria-hidden />
      <section
        className="rise-in absolute flex flex-col rounded-3xl bg-white p-5 text-[#1A1430] shadow-[0_24px_60px_rgba(26,20,48,.35)]"
        style={{
          left, top: arrow === 'down' ? undefined : top, bottom: arrow === 'down' ? H - (box.top - 14) : undefined, width: W,
          maxHeight: Math.max(200, arrow === 'down' ? box.top - 26 : H - top - 12),
        }}
      >
        {arrow && <span aria-hidden className={`absolute size-4 rotate-45 bg-white ${arrow === 'up' ? '-top-2' : '-bottom-2'}`} style={{ left: arrowX - 8 }} />}
        <div className="flex items-start gap-2.5">
          <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-[#FFF1C7] text-[#8A5A00]"><Lightbulb size={15} aria-hidden /></span>
          <h2 id="guide-title" className="min-w-0 flex-1 text-[17px] font-bold leading-snug" style={{ textWrap: 'pretty', fontStretch: 'normal' }}>{tip.title}</h2>
          <button type="button" onClick={done} aria-label="Close tips" className="-mr-2 -mt-1.5 grid size-9 shrink-0 place-items-center rounded-full text-[#5E5779] hover:bg-[#F1EEFA]"><X size={18} aria-hidden /></button>
        </div>
        {/* Long tips (Tamil, Malayalam…) scroll here; the buttons below always stay in view. */}
        <p className="mt-2 min-h-12 flex-1 overflow-y-auto text-[15px] leading-relaxed text-[#4B4466]">{tip.text}</p>
        <div className="mt-4 flex shrink-0 items-center justify-end gap-3">
          <span className="flex shrink-0 items-center gap-2">
            {tips.length > 1 && <span className="num text-xs text-[#8C85A8]">{step + 1}/{tips.length}</span>}
            <button type="button" onClick={() => (last ? done() : setStep(step + 1))} className="h-10 rounded-full bg-[#6A3DF0] px-5 text-sm font-semibold text-white">{last ? 'Got it' : 'Next'}</button>
          </span>
        </div>
      </section>
    </div>,
    document.body,
  );
}