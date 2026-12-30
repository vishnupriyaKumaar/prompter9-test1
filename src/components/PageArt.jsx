// One drawing for each section of the app. Every colour comes from the theme,
// so the drawings change with the background colour chosen in Settings.
const V = 'var(--color-violet)';
const B = 'var(--color-blue)';
const C = 'var(--color-cue)';
const L = 'var(--color-lilac)';
const I = 'var(--color-ink)';
const P = 'var(--color-raised)';
const N = 'var(--color-panel)';

function Glow({ id }) {
  return (
    <defs>
      <linearGradient id={`${id}-a`} x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor={V} />
        <stop offset="1" stopColor={B} />
      </linearGradient>
      <radialGradient id={`${id}-g`}>
        <stop offset="0" stopColor={L} stopOpacity="0.55" />
        <stop offset="1" stopColor={L} stopOpacity="0" />
      </radialGradient>
    </defs>
  );
}

const Lines = ({ x, y, w, n = 3, gap = 9, color = I, o = 0.35, hi }) => (
  <g>
    {Array.from({ length: n }, (_, i) => (
      <rect key={i} x={x} y={y + i * gap} width={w * (i === n - 1 ? 0.6 : 1 - (i % 2) * 0.15)} height="4" rx="2"
        fill={hi === i ? C : color} opacity={hi === i ? 1 : o} />
    ))}
  </g>
);

const DRAW = {
  dashboard: (id) => (
    <>
      <ellipse cx="100" cy="72" rx="92" ry="60" fill={`url(#${id}-g)`} />
      {/* prompter glass over a camera */}
      <rect x="38" y="22" width="124" height="74" rx="10" fill={N} stroke={`url(#${id}-a)`} strokeWidth="3" />
      <Lines x={52} y={38} w={96} n={4} gap={12} hi={1} />
      <path d="M152 60 l7 -5 v10 z M48 60 l-7 -5 v10 z" fill={C} />
      <rect x="84" y="100" width="32" height="20" rx="5" fill={`url(#${id}-a)`} />
      <circle cx="100" cy="110" r="6" fill={N} />
      <circle cx="100" cy="110" r="3" fill={C} />
      <rect x="70" y="122" width="60" height="5" rx="2.5" fill={I} opacity="0.25" />
      <circle cx="170" cy="26" r="7" fill="#ff4d5e" />
    </>
  ),
  upload: (id) => (
    <>
      <ellipse cx="100" cy="74" rx="90" ry="58" fill={`url(#${id}-g)`} />
      <path d="M40 66 h40 l8 9 h72 v46 a6 6 0 0 1 -6 6 h-108 a6 6 0 0 1 -6 -6 z" fill={`url(#${id}-a)`} />
      <g transform="rotate(-10 72 44)"><rect x="56" y="18" width="40" height="52" rx="5" fill={P} stroke={L} strokeWidth="1.5" /><Lines x={63} y={30} w={26} n={4} gap={8} /></g>
      <g transform="rotate(8 124 40)"><rect x="106" y="14" width="40" height="52" rx="5" fill={P} stroke={L} strokeWidth="1.5" /><Lines x={113} y={26} w={26} n={4} gap={8} hi={0} /></g>
      <path d="M40 80 h120 v41 a6 6 0 0 1 -6 6 h-108 a6 6 0 0 1 -6 -6 z" fill={V} opacity="0.85" />
      <path d="M100 116 v-24 m-10 10 l10 -10 l10 10" stroke={C} strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  library: (id) => (
    <>
      <ellipse cx="100" cy="74" rx="90" ry="58" fill={`url(#${id}-g)`} />
      {[0, 1, 2, 3, 4].map((i) => (
        <g key={i} transform={`translate(${34 + i * 26} ${30 + (i % 2) * 8}) rotate(${i === 4 ? 12 : 0} 10 40)`}>
          <rect width="22" height={80 - (i % 2) * 8} rx="4" fill={i % 2 ? B : V} opacity={0.55 + i * 0.1} />
          <rect x="5" y="12" width="12" height="4" rx="2" fill={i === 2 ? C : I} opacity={i === 2 ? 1 : 0.5} />
          <rect x="5" y="22" width="8" height="3" rx="1.5" fill={I} opacity="0.35" />
        </g>
      ))}
      <rect x="24" y="114" width="152" height="8" rx="4" fill={`url(#${id}-a)`} />
    </>
  ),
  editor: (id) => (
    <>
      <ellipse cx="100" cy="72" rx="90" ry="58" fill={`url(#${id}-g)`} />
      <rect x="44" y="16" width="96" height="112" rx="8" fill={P} stroke={`url(#${id}-a)`} strokeWidth="2.5" />
      <rect x="56" y="30" width="48" height="7" rx="3.5" fill={I} opacity="0.7" />
      <Lines x={56} y={48} w={70} n={6} gap={11} hi={2} />
      <g transform="rotate(38 150 70)">
        <rect x="143" y="22" width="14" height="76" rx="3" fill={`url(#${id}-a)`} />
        <path d="M143 98 l7 16 l7 -16 z" fill={C} />
        <rect x="143" y="22" width="14" height="10" rx="3" fill={L} />
      </g>
    </>
  ),
  flow: (id) => (
    <>
      <ellipse cx="100" cy="72" rx="92" ry="58" fill={`url(#${id}-g)`} />
      {[0, 1, 2].map((i) => (
        <path key={i} d={`M18 ${50 + i * 20} C 60 ${30 + i * 20}, 90 ${76 + i * 20}, 130 ${52 + i * 20} S 176 ${40 + i * 20}, 186 ${50 + i * 20}`}
          stroke={i === 1 ? C : `url(#${id}-a)`} strokeWidth={i === 1 ? 5 : 4} fill="none" strokeLinecap="round" opacity={i === 1 ? 1 : 0.75} />
      ))}
      <circle cx="152" cy="34" r="20" fill={N} stroke={L} strokeWidth="2" />
      <path d="M140 40 a13 13 0 0 1 24 0" stroke={I} strokeOpacity="0.4" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M152 40 l8 -10" stroke={C} strokeWidth="3" strokeLinecap="round" />
      <circle cx="152" cy="40" r="3" fill={C} />
      <path d="M176 70 l8 0 l-4 -5 m4 5 l-4 5" stroke={C} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  videos: (id) => (
    <>
      <ellipse cx="100" cy="72" rx="90" ry="58" fill={`url(#${id}-g)`} />
      <g transform="rotate(-6 100 72)">
        <rect x="26" y="34" width="148" height="76" rx="8" fill={`url(#${id}-a)`} />
        {Array.from({ length: 9 }, (_, i) => (
          <g key={i}>
            <rect x={34 + i * 16} y="39" width="8" height="6" rx="1.5" fill={N} />
            <rect x={34 + i * 16} y="99" width="8" height="6" rx="1.5" fill={N} />
          </g>
        ))}
        <rect x="36" y="50" width="128" height="44" rx="4" fill={N} opacity="0.9" />
        <circle cx="100" cy="72" r="15" fill={C} />
        <path d="M95 64 l13 8 l-13 8 z" fill={N} />
      </g>
    </>
  ),
  settings: (id) => (
    <>
      <ellipse cx="100" cy="72" rx="90" ry="58" fill={`url(#${id}-g)`} />
      {[0, 1, 2].map((i) => (
        <g key={i}>
          <rect x="34" y={36 + i * 30} width="132" height="6" rx="3" fill={I} opacity="0.2" />
          <rect x="34" y={36 + i * 30} width={[80, 112, 48][i]} height="6" rx="3" fill={`url(#${id}-a)`} />
          <circle cx={34 + [80, 112, 48][i]} cy={39 + i * 30} r="9" fill={i === 1 ? C : P} stroke={L} strokeWidth="2" />
        </g>
      ))}
    </>
  ),
  language: (id) => (
    <>
      <ellipse cx="100" cy="72" rx="90" ry="58" fill={`url(#${id}-g)`} />
      <path d="M30 30 h74 a10 10 0 0 1 10 10 v34 a10 10 0 0 1 -10 10 h-50 l-16 14 v-14 h-8 a10 10 0 0 1 -10 -10 v-34 a10 10 0 0 1 10 -10 z" fill={`url(#${id}-a)`} />
      <path d="M96 56 h74 a10 10 0 0 1 10 10 v34 a10 10 0 0 1 -10 10 h-8 v14 l-16 -14 h-50 a10 10 0 0 1 -10 -10 v-34 a10 10 0 0 1 10 -10 z" fill={P} stroke={L} strokeWidth="2" />
      <text x="67" y="66" textAnchor="middle" fontSize="26" fontWeight="700" fill={C} fontFamily="'Noto Sans Tamil', sans-serif">அ</text>
      <text x="133" y="93" textAnchor="middle" fontSize="24" fontWeight="700" fill={I} fontFamily="'Noto Sans Devanagari', sans-serif">अ A</text>
    </>
  ),
  appearance: (id) => (
    <>
      <ellipse cx="100" cy="72" rx="90" ry="58" fill={`url(#${id}-g)`} />
      <path d="M100 18 a54 54 0 1 0 0 108 c10 0 12 -9 6 -16 c-6 -7 -2 -16 8 -16 h14 a26 26 0 0 0 26 -26 c0 -28 -24 -50 -54 -50 z" fill={P} stroke={`url(#${id}-a)`} strokeWidth="3" />
      <circle cx="72" cy="52" r="10" fill={V} />
      <circle cx="102" cy="40" r="10" fill={B} />
      <circle cx="130" cy="56" r="10" fill={C} />
      <circle cx="68" cy="86" r="10" fill={L} />
      <circle cx="94" cy="108" r="6" fill={I} opacity="0.3" />
    </>
  ),
  ai: (id) => (
    <>
      <ellipse cx="100" cy="72" rx="92" ry="60" fill={`url(#${id}-g)`} />
      {[0, 1, 2].map((i) => (
        <g key={i} opacity={0.9 - i * 0.25}>
          <path d={`M${62 - i * 14} ${48 - i * 6} a${40 + i * 16} ${40 + i * 16} 0 0 0 0 ${54 + i * 12}`} stroke={i === 0 ? C : `url(#${id}-a)`} strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d={`M${138 + i * 14} ${48 - i * 6} a${40 + i * 16} ${40 + i * 16} 0 0 1 0 ${54 + i * 12}`} stroke={i === 0 ? C : `url(#${id}-a)`} strokeWidth="4" fill="none" strokeLinecap="round" />
        </g>
      ))}
      <rect x="84" y="28" width="32" height="58" rx="16" fill={`url(#${id}-a)`} />
      <rect x="92" y="40" width="16" height="3" rx="1.5" fill={N} opacity="0.6" />
      <rect x="92" y="48" width="16" height="3" rx="1.5" fill={N} opacity="0.6" />
      <path d="M74 74 a26 26 0 0 0 52 0 M100 100 v16 m-14 0 h28" stroke={L} strokeWidth="4" fill="none" strokeLinecap="round" />
      <path d="M150 18 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z M44 104 l2 6 l6 2 l-6 2 l-2 6 l-2 -6 l-6 -2 l6 -2 z" fill={C} />
    </>
  ),
  cloud: (id) => (
    <>
      <ellipse cx="100" cy="72" rx="90" ry="58" fill={`url(#${id}-g)`} />
      <path d="M58 106 a26 26 0 0 1 -2 -52 a34 34 0 0 1 64 -10 a26 26 0 0 1 32 26 a18 18 0 0 1 -4 36 z" fill={`url(#${id}-a)`} />
      <rect x="86" y="70" width="28" height="24" rx="5" fill={N} />
      <path d="M92 70 v-6 a8 8 0 0 1 16 0 v6" stroke={N} strokeWidth="4" fill="none" />
      <circle cx="100" cy="82" r="4" fill={C} />
    </>
  ),
  storage: (id) => (
    <>
      <ellipse cx="100" cy="72" rx="90" ry="58" fill={`url(#${id}-g)`} />
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(0 ${i * 28})`}>
          <path d="M50 34 v18 a50 12 0 0 0 100 0 v-18" fill={i === 0 ? V : B} opacity={1 - i * 0.2} />
          <ellipse cx="100" cy="34" rx="50" ry="12" fill={P} stroke={L} strokeWidth="1.5" />
          <circle cx="136" cy="50" r="3" fill={C} />
        </g>
      ))}
    </>
  ),
  recording: (id) => (
    <>
      <ellipse cx="100" cy="72" rx="90" ry="58" fill={`url(#${id}-g)`} />
      <rect x="30" y="26" width="140" height="88" rx="10" fill={N} stroke={`url(#${id}-a)`} strokeWidth="3" />
      <circle cx="100" cy="70" r="18" fill={C} />
      <path d="M94 61 l15 9 l-15 9 z" fill={N} />
      <rect x="42" y="100" width="116" height="4" rx="2" fill={I} opacity="0.2" />
      <rect x="42" y="100" width="54" height="4" rx="2" fill={`url(#${id}-a)`} />
    </>
  ),
};

/** A drawing for a section, in the current theme's colours. */
export default function PageArt({ name, className = '' }) {
  const id = `art-${name}`;
  const draw = DRAW[name];
  if (!draw) return null;
  return (
    <svg viewBox="0 0 200 140" className={`pointer-events-none select-none ${className}`} aria-hidden focusable="false">
      <Glow id={id} />
      {draw(id)}
    </svg>
  );
}
