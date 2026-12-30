import DOTS from './logoDots.json';

// The logo, drawn in the theme's colours.
const paths = [0, 1].map((green) => DOTS.filter((d) => d[3] === green).map(([x, y, r]) => `M${x + r * 1.28} ${y}a${r * 1.28} ${r * 1.28} 0 1 0 ${-r * 2.56} 0a${r * 1.28} ${r * 1.28} 0 1 0 ${r * 2.56} 0`).join(''));

export default function Logo({ className = '' }) {
  return (
    <svg viewBox="6 6 226 226" aria-hidden className={className}>
      <path d={paths[0]} fill="var(--logo-b)" />
      <path d={paths[1]} fill="var(--logo-a)" />
    </svg>
  );
}
