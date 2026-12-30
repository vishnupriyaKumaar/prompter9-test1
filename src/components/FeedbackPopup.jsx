import { useEffect, useMemo, useRef } from 'react';
import { CircleCheck, Sparkles, TriangleAlert, Volume2, X } from 'lucide-react';
import { PART_NAMES, compare, frame9 } from '../modules/recording/frame9.js';
import { Button } from './ui.jsx';
import { summary } from '../modules/recording/feedback.js';

/** A score out of 9 with its change since the last take: ▲ up, ▼ down. */
export function Change({ value, className = '' }) {
  if (value === null || value === undefined || value === 0) return null;
  const up = value > 0;
  return (
    <span className={`num text-xs font-bold ${up ? 'text-[#14853A]' : 'text-[#C0392B]'} ${className}`} aria-label={`${up ? 'up' : 'down'} ${Math.abs(value)} since your last take`}>
      {up ? '▲' : '▼'}{Math.abs(value).toFixed(1)}
    </span>
  );
}

/** The feedback after a take: a short popup, four or five lines, that closes with one tap. */
export default function FeedbackPopup({ rec, previous, checking, onClose }) {
  const data = useMemo(() => summary(rec), [rec]);
  const score = useMemo(() => frame9(rec), [rec]);
  const change = useMemo(() => compare(score, previous ? frame9(previous) : null), [score, previous]);
  const box = useRef(null);
  useEffect(() => {
    box.current?.focus();
    const esc = (e) => e.key === 'Escape' && onClose();
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [onClose]);
  if (!data) return null;
  const all = data.all.total > 0 && data.all.good === data.all.total;
  return (
    <div className="fade-in fixed inset-0 z-50 flex items-end justify-center bg-[#1A1430]/45 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:items-center" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <section ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="fb-title" className="rise-in w-full max-w-md rounded-[28px] bg-panel p-5 text-ink shadow-2xl outline-none sm:p-6">
        <div className="flex items-start gap-3">
          <span className={`grid size-11 shrink-0 place-items-center rounded-2xl ${all ? 'bg-[#19A332] text-white' : 'bg-cue text-black'}`}><Sparkles size={22} aria-hidden /></span>
          <h2 id="fb-title" className="min-w-0 flex-1 pt-1.5 text-lg font-bold leading-snug">{data.headline}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 grid size-10 shrink-0 place-items-center rounded-full text-mute hover:bg-raised"><X size={20} aria-hidden /></button>
        </div>
        {score && (
          <div className="mt-4 flex items-center gap-3 rounded-2xl bg-[#F1ECFF] px-4 py-2.5">
            <span className="text-sm font-bold tracking-wide text-violet" translate="no">Frame9</span>
            <span className="num text-2xl font-black text-ink">{score.score.toFixed(1)}<span className="text-base font-semibold text-mute">/9</span></span>
            <Change value={change?.score} />
            <span className="ml-auto text-right text-xs leading-tight text-mute">Voice, speed, flow, actions, expressions, communication</span>
          </div>
        )}
        <ul className="mt-4 space-y-2.5">
          {data.lines.map((l, i) => (
            <li key={i} className="flex gap-2.5 text-[15px] leading-snug">
              {l.tone === 'good' ? <CircleCheck size={19} className="mt-0.5 shrink-0 text-[#19A332]" aria-hidden />
                : l.tone === 'noise' ? <Volume2 size={19} className="mt-0.5 shrink-0 text-blue" aria-hidden />
                  : l.tone === 'improve' ? <TriangleAlert size={19} className="mt-0.5 shrink-0 text-[#C27C00]" aria-hidden />
                    : <span className="w-[19px] shrink-0" />}
              <span className="min-w-0 flex-1">
                {l.section && <b className="font-semibold">Section {l.section}: </b>}
                {l.text}
                {l.words?.length > 0 && <span translate="no" className="font-semibold text-[#8A5A00]"> {l.words.join(', ')}</span>}
                {l.section && sectionOf(score, l.section)?.weakest && <span className="text-mute"> Work on: {PART_NAMES[sectionOf(score, l.section).weakest].toLowerCase()}.</span>}
              </span>
              {l.section && sectionOf(score, l.section) && (
                <span className="flex shrink-0 flex-col items-end">
                  <span className="num rounded-lg bg-raised px-1.5 py-0.5 text-sm font-bold">{sectionOf(score, l.section).score.toFixed(1)}<span className="text-xs font-medium text-mute">/9</span></span>
                  <Change value={change?.sections[l.section]} />
                </span>
              )}
            </li>
          ))}
        </ul>
        {(checking || rec.whisper) && (
          <p className="mt-3 text-xs text-mute" role="status">
            {rec.whisper ? 'Checked word by word by Whisper.' : 'Whisper is checking every word; this updates by itself in a moment.'}
          </p>
        )}
        <div className="mt-5 flex">
          <Button className="flex-1" onClick={onClose}>Cancel</Button>
        </div>
      </section>
    </div>
  );
}

const sectionOf = (score, n) => score?.sections.find((s) => s.n === n);
