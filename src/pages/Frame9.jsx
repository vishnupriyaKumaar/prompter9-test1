import { useEffect, useMemo, useRef, useState } from 'react';
import { Video } from 'lucide-react';
import { Button, Empty, Page } from '../components/ui.jsx';
import Guide from '../components/Guide.jsx';
import { useApp } from '../state/app.jsx';
import { listRecordings } from '../modules/storage/repo.js';
import { daily, dayOf, frame9, withTake } from '../modules/recording/frame9.js';

const DAY = 86400000;
const toMs = (day) => new Date(`${day}T12:00:00`).getTime();
const nice = (day, long) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, long ? { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });

/** Your Frame9 day by day: the average score of each day's takes, between two dates. */
export default function Frame9() {
  const { settings, updateSettings } = useApp();
  const log = settings.frame9?.log || [];

  // Takes recorded before Frame9 existed join the history once.
  useEffect(() => {
    document.title = 'Frame9 | Prompter9';
    listRecordings().then((all) => {
      let next = log;
      for (const r of all) next = withTake(next, r, frame9(r)) || next;
      if (next !== log) updateSettings('frame9', { log: next });
    }, () => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const days = useMemo(() => daily(log), [log]);
  const today = dayOf(Date.now());
  const [from, setFrom] = useState(() => dayOf(Date.now() - 29 * DAY));
  const [to, setTo] = useState(today);
  const shown = days.filter((d) => d.day >= from && d.day <= to);
  const average = shown.length ? Math.round((shown.reduce((a, d) => a + d.score, 0) / shown.length) * 10) / 10 : null;
  const best = shown.reduce((b, d) => (!b || d.score > b.score ? d : b), null);
  const takes = shown.reduce((a, d) => a + d.takes, 0);
  const preset = (n) => {
    setTo(today);
    setFrom(n ? dayOf(Date.now() - (n - 1) * DAY) : days[0]?.day || today);
  };

  return (
    <Page title="Frame9" intro="Every take earns a score out of 9 for voice, speed, flow, actions, expressions and communication. Here is how your days add up.">
      <Guide page="frame9" />
      {!days.length ? (
        <Empty icon={Video} title="Your first Frame9 is one take away" text="Record a script and your score appears here, day after day, so you can watch yourself grow.">
          <Button kind="record" icon={Video} to="/studio">Record</Button>
        </Empty>
      ) : (
        <div className="space-y-5">
          <div id="frame9-range" className="flex flex-wrap items-end gap-3 rounded-2xl border border-line bg-panel p-4">
            <label className="grid gap-1 text-sm font-medium">
              From
              <input type="date" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className="h-11 rounded-xl border border-line bg-raised px-3 text-base" />
            </label>
            <label className="grid gap-1 text-sm font-medium">
              To
              <input type="date" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className="h-11 rounded-xl border border-line bg-raised px-3 text-base" />
            </label>
            <div className="flex gap-1.5">
              {[[7, '7 days'], [30, '30 days'], [0, 'All']].map(([n, label]) => (
                <button key={label} type="button" onClick={() => preset(n)} className="h-11 rounded-xl border border-line px-3 text-sm font-semibold hover:bg-raised">{label}</button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <p className="num text-5xl font-black">{average === null ? '–' : average.toFixed(1)}<span className="text-xl font-semibold text-mute">/9</span></p>
            <p className="text-mute">
              {shown.length ? `Average of ${shown.length} ${shown.length === 1 ? 'day' : 'days'}, ${takes} ${takes === 1 ? 'take' : 'takes'}.` : 'No takes between these dates.'}
              {best && shown.length > 1 && ` Best day: ${nice(best.day)} (${best.score.toFixed(1)}).`}
            </p>
          </div>

          {shown.length > 0 && <Chart days={shown} from={from} to={to} />}

          {shown.length > 0 && (
            <details className="rounded-2xl border border-line bg-panel p-4">
              <summary className="cursor-pointer font-semibold">Show as a table</summary>
              <table className="num mt-3 w-full text-left text-sm">
                <thead className="text-mute"><tr><th className="py-1.5 font-medium">Day</th><th className="py-1.5 font-medium">Frame9</th><th className="py-1.5 font-medium">Takes</th></tr></thead>
                <tbody>
                  {[...shown].reverse().map((d) => (
                    <tr key={d.day} className="border-t border-line"><td className="py-1.5">{nice(d.day, true)}</td><td className="py-1.5 font-semibold">{d.score.toFixed(1)}</td><td className="py-1.5">{d.takes}</td></tr>
                  ))}
                </tbody>
              </table>
            </details>
          )}
        </div>
      )}
    </Page>
  );
}

/** One series, so no legend: a 2px line, round markers, a crosshair and tooltip on hover or touch. */
function Chart({ days, from, to }) {
  const box = useRef(null);
  const [width, setWidth] = useState(600);
  const [hover, setHover] = useState(null);
  useEffect(() => {
    const el = box.current;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(260, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 260;
  const pad = { l: 34, r: 16, t: 16, b: 34 };
  const x0 = toMs(from);
  const x1 = Math.max(toMs(to), x0 + DAY);
  const X = (day) => pad.l + ((toMs(day) - x0) / (x1 - x0)) * (width - pad.l - pad.r);
  const Y = (v) => pad.t + (1 - v / 9) * (H - pad.t - pad.b);
  const points = days.map((d) => ({ ...d, x: X(d.day), y: Y(d.score) }));
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('');
  // About five date labels, whatever the range
  const span = Math.round((x1 - x0) / DAY);
  const step = Math.max(1, Math.ceil(span / 5));
  const ticks = [];
  for (let t = x0; t <= x1 + 1; t += step * DAY) ticks.push(dayOf(t));
  const pick = (clientX) => {
    const r = box.current.getBoundingClientRect();
    const x = clientX - r.left;
    setHover(points.reduce((b, p) => (!b || Math.abs(p.x - x) < Math.abs(b.x - x) ? p : b), null));
  };
  return (
    <figure className="rounded-2xl border border-line bg-panel p-3 sm:p-4">
      <figcaption className="mb-2 px-1 text-sm font-semibold">Daily Frame9</figcaption>
      <div
        ref={box} className="relative touch-pan-y select-none"
        onPointerMove={(e) => pick(e.clientX)} onPointerDown={(e) => pick(e.clientX)} onPointerLeave={() => setHover(null)}
      >
        <svg width={width} height={H} role="img" aria-label={`Daily Frame9 from ${nice(from, true)} to ${nice(to, true)}`} className="block overflow-visible">
          {[0, 3, 6, 9].map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={width - pad.r} y1={Y(v)} y2={Y(v)} stroke="currentColor" className="text-line" strokeWidth="1" />
              <text x={pad.l - 8} y={Y(v)} dy="0.32em" textAnchor="end" className="num fill-mute text-[11px]">{v}</text>
            </g>
          ))}
          {ticks.map((d) => (
            <text key={d} x={X(d)} y={H - 10} textAnchor="middle" className="fill-mute text-[11px]">{nice(d)}</text>
          ))}
          {hover && <line x1={hover.x} x2={hover.x} y1={pad.t} y2={H - pad.b} stroke="#6A3DF0" strokeOpacity="0.35" strokeWidth="1" />}
          <path d={path} fill="none" stroke="#6A3DF0" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {points.map((p) => (
            <circle key={p.day} cx={p.x} cy={p.y} r={hover?.day === p.day ? 6 : 4} fill="#6A3DF0" stroke="var(--color-panel)" strokeWidth="2" />
          ))}
        </svg>
        {hover && (
          <div
            className="pointer-events-none absolute z-10 rounded-xl border border-line bg-panel px-3 py-2 text-sm shadow-lg"
            style={{ left: Math.min(width - 150, Math.max(0, hover.x - 70)), top: Math.max(0, hover.y - 72) }}
          >
            <p className="font-semibold">{nice(hover.day, true)}</p>
            <p className="num">Frame9 <b>{hover.score.toFixed(1)}</b>/9 · {hover.takes} {hover.takes === 1 ? 'take' : 'takes'}</p>
          </div>
        )}
      </div>
    </figure>
  );
}
