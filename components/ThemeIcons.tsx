import type { ThemeId } from "@/lib/themes";

// One small drawing per colour theme, in that theme's own colours (not the
// current theme's), so the picker shows what each one is.

function Booktions() {
  return (
    <>
      <path d="M24 13c-4-3-10-4-16-3v24c6-1 12 0 16 3z" fill="#26428b" />
      <path d="M24 13c4-3 10-4 16-3v24c-6-1-12 0-16 3z" fill="#516ac8" />
      <path d="M24 13v24" stroke="#f4f6fb" strokeWidth="1.2" />
      <path d="M32 9.5v9l2.2-1.8 2.2 1.8v-9.4" fill="#e3af64" />
    </>
  );
}

function Strawberry() {
  return (
    <>
      <path d="M24 15c8.5 0 14 4.2 14 11 0 8.6-7.6 16.4-14 18.5C17.6 42.4 10 34.6 10 26c0-6.8 5.5-11 14-11z" fill="#c8283f" />
      <path d="M24 15c8.5 0 14 4.2 14 11 0 8.6-7.6 16.4-14 18.5 4-4 7-11 7-18 0-5-2.5-9-7-11.5z" fill="#a71f33" opacity="0.55" />
      <path d="M24 17l-7.5-4 5 .2L19 7.5l5 4 5-4-2.5 5.7 5-.2z" fill="#4f8a3c" />
      <path d="M24 12.5V6" stroke="#4f8a3c" strokeWidth="2" strokeLinecap="round" />
      {[
        [18, 23],
        [24, 22],
        [30, 23],
        [15, 29],
        [21, 29],
        [27, 29],
        [33, 29],
        [19, 35],
        [25, 35],
        [30, 35],
        [24, 40],
      ].map(([x, y]) => (
        <ellipse key={`${x}-${y}`} cx={x} cy={y} rx="0.9" ry="1.3" fill="#ffd9a0" />
      ))}
    </>
  );
}

function Frog() {
  return (
    <>
      <ellipse cx="24" cy="30" rx="16" ry="11.5" fill="#3b7a29" />
      <circle cx="15" cy="18.5" r="6.5" fill="#3b7a29" />
      <circle cx="33" cy="18.5" r="6.5" fill="#3b7a29" />
      <circle cx="15" cy="18.5" r="4" fill="#fbfdf7" />
      <circle cx="33" cy="18.5" r="4" fill="#fbfdf7" />
      <circle cx="16" cy="19" r="2" fill="#18301a" />
      <circle cx="32" cy="19" r="2" fill="#18301a" />
      <path d="M15.5 31c5 4.5 12 4.5 17 0" fill="none" stroke="#18301a" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="12.5" cy="29" r="2" fill="#d9b836" opacity="0.8" />
      <circle cx="35.5" cy="29" r="2" fill="#d9b836" opacity="0.8" />
    </>
  );
}

function Horse() {
  return (
    <>
      <path
        d="M31 7l-1.6 4.4C24 13 18.5 18 15 24.5l-4.6 7.2c-1.2 2-.4 4.3 1.8 4.8l3.4.8c1.6.4 3-.3 3.8-1.6l3-4.6c.9 2.9.7 6-.6 9.2L19.5 44h18c1-6.5 1-13-.6-19.2-1.2-4.6-3-8.6-5.2-11.8z"
        fill="#8a4b22"
      />
      <path
        d="M31 7c3.6 3.4 6.4 8 7.6 13.4 1.4 6.4 1.4 14.6.4 23.6h-3c1-7.6 1.2-15-.4-21.2C34.4 17.2 32.6 12 29.4 9z"
        fill="#2e1f14"
      />
      <circle cx="23.2" cy="20" r="1.5" fill="#fcf8f1" />
      <path d="M13 34.5l3.2.6" stroke="#2e1f14" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M17 26.5c2.4 2.6 3.8 5.3 4.2 8" fill="none" stroke="#c99a4b" strokeWidth="1.6" strokeLinecap="round" />
    </>
  );
}

function Sky() {
  return (
    <>
      <g stroke="#f2b544" strokeWidth="2" strokeLinecap="round">
        <path d="M31 5v3M42 16h-3M38.8 8.2l-2.1 2.1M23.2 8.2l2.1 2.1" />
      </g>
      <circle cx="31" cy="17" r="7.5" fill="#f2b544" />
      <path
        d="M13 39a7.5 7.5 0 0 1-1-14.9 9.5 9.5 0 0 1 18-2.6 7 7 0 0 1 8.5 6.8A5.4 5.4 0 0 1 37 39z"
        fill="#f9fcff"
        stroke="#9ec3e6"
        strokeWidth="1.4"
      />
      <path d="M17 33h12" stroke="#1d6aab" strokeWidth="1.4" strokeLinecap="round" opacity="0.35" />
    </>
  );
}

function Moon() {
  return (
    <>
      <path d="M29 7.5a16.5 16.5 0 1 0 11.8 27.8A13.5 13.5 0 0 1 29 7.5z" fill="#e3af64" />
      <path d="M12 12l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z" fill="#f6f3e7" />
      <path d="M38 11l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4-1.4-.6 1.4-.6z" fill="#8fa2e6" />
      <path d="M41 24l.5 1.1 1.1.5-1.1.5-.5 1.1-.5-1.1-1.1-.5 1.1-.5z" fill="#f6f3e7" />
      <circle cx="9" cy="28" r="0.9" fill="#8fa2e6" />
    </>
  );
}

function Rose() {
  return (
    <>
      <path d="M24 29c0 5 .4 10 0 15" stroke="#66836a" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M24 37c-3-4-8-4.4-10.5-2.6 2.4 3.4 7.6 4 10.5 2.6z" fill="#66836a" />
      <path d="M24 34c2.6-3.2 6.8-3.6 9-2.2-2 2.9-6.4 3.4-9 2.2z" fill="#66836a" opacity="0.85" />
      <path d="M13 17c0-6 5-9.5 11-9.5S35 11 35 17c0 6.6-5 12-11 12S13 23.6 13 17z" fill="#9a4757" />
      <path d="M17 16c1.5-4 4.5-5.5 7.5-5.5 3.6 0 6.5 2.6 6.5 6.3 0 4.2-3.3 7.2-7 7.2-3 0-5.4-2-5.4-4.8 0-2.4 1.8-4.2 4-4.2 1.9 0 3.3 1.3 3.3 3"
        fill="none" stroke="#e3a1a8" strokeWidth="1.7" strokeLinecap="round" />
    </>
  );
}

function Fire() {
  return (
    <>
      <path
        d="M25.5 4c1.4 6-3.2 8.6-6 12.4C16.8 20 14 24 14 29.5 14 37 19 43 24.5 43S35 37.6 35 30.5c0-4.6-2.2-8-4.4-10.4.4 3-.8 5.6-2.8 6.6 1-6.4-.6-15.6-2.3-22.7z"
        fill="#ff7a2f"
      />
      <path
        d="M24.5 43c-3.8 0-6.5-3-6.5-7 0-4.4 3.6-6.8 5.4-10.4 1.8 2.4 1.4 5.2 3.6 6.4.6-1.4.8-2.8.6-4.2 2.2 2.2 3.4 4.6 3.4 8 0 4.2-2.8 7.2-6.5 7.2z"
        fill="#ffc247"
      />
      <path d="M24.6 43c-1.6 0-2.8-1.4-2.8-3.2 0-2.2 1.6-3.4 2.8-5.4 1.2 2 2.8 3.2 2.8 5.4 0 1.8-1.2 3.2-2.8 3.2z" fill="#fff3d6" />
    </>
  );
}

function Heart() {
  return (
    <>
      <path d="M24 40.5C11.5 32.6 8 25 10.6 18.6 13.2 12.4 20.6 11.6 24 17c3.4-5.4 10.8-4.6 13.4 1.6C40 25 36.5 32.6 24 40.5z" fill="#ff8cc6" />
      <path d="M24 40.5c-6-3.8-9.6-7.6-11.4-11.2 4.6 4.4 12 4.6 18.6.4 3.4-2.2 5.8-5.6 6.4-9.4 1 5.8-2.8 12.6-13.6 20.2z" fill="#c4217c" opacity="0.5" />
      <ellipse cx="16.5" cy="20.5" rx="2.4" ry="1.5" transform="rotate(-35 16.5 20.5)" fill="#fffafd" opacity="0.85" />
      <path d="M38 6l1 2.6 2.6 1-2.6 1-1 2.6-1-2.6-2.6-1 2.6-1z" fill="#9461dc" />
      <path d="M9 34l.7 1.7 1.7.7-1.7.7L9 38.8l-.7-1.7-1.7-.7 1.7-.7z" fill="#9461dc" opacity="0.8" />
    </>
  );
}

function Arcade() {
  return (
    <>
      <rect x="8" y="9" width="32" height="30" rx="4" fill="#211a46" stroke="#ff4fd8" strokeWidth="2" />
      <path d="M14 18h20M14 24h12M14 30h16" stroke="#5ee7ff" strokeWidth="2" strokeLinecap="round" />
      <circle cx="34" cy="29" r="3" fill="#ffe66d" />
    </>
  );
}

function Gameboy() {
  return (
    <>
      <rect x="12" y="5" width="24" height="38" rx="4" fill="#9caf52" stroke="#365c3b" strokeWidth="2" />
      <rect x="16" y="10" width="16" height="13" rx="1" fill="#dfe7b2" stroke="#365c3b" strokeWidth="1.5" />
      <path d="M18 31h6M21 28v6M29 30h2M29 34h2" stroke="#365c3b" strokeWidth="2" strokeLinecap="round" />
    </>
  );
}

function Terminal() {
  return (
    <>
      <rect x="7" y="9" width="34" height="29" rx="3" fill="#0e1d15" stroke="#62e58b" strokeWidth="2" />
      <path d="m13 17 5 4-5 4M22 26h10" stroke="#d9ff70" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

function Fig() {
  return (
    <>
      <path d="M24 8c6 1 10 6 10 13 0 11-6 20-10 20S14 32 14 21c0-7 4-12 10-13z" fill="#3B1F3A" />
      <path d="M18 6.5c2-1.5 4.5-1.8 6-1 1.5-.8 4-.5 6 1-1.8 1.6-4 2.2-6 1.6-2 .6-4.2 0-6-1.6z" fill="#5c7a4a" />
      <ellipse cx="24" cy="24" rx="7.5" ry="11" fill="#8a2f45" />
      <g stroke="#f2c6c0" strokeWidth="0.9" strokeLinecap="round" opacity="0.9">
        <path d="M24 15v18M19 17l10 14M29 17l-10 14M17 24h14" />
      </g>
      {[[20, 19], [27, 19], [24, 24], [20, 29], [27, 29]].map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="1" fill="#f6d9d4" />
      ))}
    </>
  );
}

function Olive() {
  return (
    <>
      <path d="M10 10c8 2 14 2 20-2" stroke="#5c7a4a" strokeWidth="2" strokeLinecap="round" fill="none" />
      <ellipse cx="16" cy="18" rx="6" ry="8" transform="rotate(-25 16 18)" fill="#4c5409" />
      <ellipse cx="30" cy="14" rx="5.5" ry="7.5" transform="rotate(15 30 14)" fill="#b7c24a" />
      <ellipse cx="22" cy="30" rx="6.5" ry="8.5" transform="rotate(-10 22 30)" fill="#8a9a2f" />
      <ellipse cx="14" cy="16" rx="1.6" ry="2.2" transform="rotate(-25 14 16)" fill="#fff" opacity="0.4" />
    </>
  );
}

function Cherry() {
  return (
    <>
      <path d="M22 6c2 6 1 11-2 15M22 6c4 4 7 7 10 8" stroke="#5c7a4a" strokeWidth="1.8" strokeLinecap="round" fill="none" />
      <circle cx="16" cy="28" r="9" fill="#5a1220" />
      <circle cx="30" cy="25" r="8" fill="#d1435f" />
      <ellipse cx="13" cy="25" rx="1.8" ry="2.4" fill="#fff" opacity="0.35" />
      <ellipse cx="27.5" cy="22" rx="1.6" ry="2.1" fill="#fff" opacity="0.4" />
    </>
  );
}

function Violet() {
  return (
    <>
      <path d="M24 6c7 2 12 8 12 16s-5 14-12 16c-7-2-12-8-12-16S17 8 24 6z" fill="#2D1C42" />
      <path d="M24 10c5 2 8.5 7 8.5 12s-3.5 10-8.5 12c-5-2-8.5-7-8.5-12s3.5-10 8.5-12z" fill="#7a5bb0" opacity="0.6" />
      <circle cx="24" cy="22" r="3.2" fill="#d6c9f0" />
    </>
  );
}

function Forest() {
  return (
    <>
      <path d="M24 6c9 6 14 14 14 20a14 14 0 0 1-28 0c0-6 5-14 14-20z" fill="#053931" />
      <path d="M24 12v26" stroke="#8fd9c4" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M24 18c-3-2-6-2-8 0M24 24c4-2 7-2 9 0M24 30c-3-2-6-2-8 0" stroke="#2e9478" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </>
  );
}

function Navy() {
  return (
    <>
      <circle cx="24" cy="24" r="16" fill="#131926" />
      <g fill="#5b74c9">
        <circle cx="18" cy="18" r="1.6" />
        <circle cx="27" cy="15" r="1.3" />
        <circle cx="32" cy="22" r="1.7" />
        <circle cx="16" cy="27" r="1.3" />
        <circle cx="23" cy="30" r="1.8" />
        <circle cx="31" cy="31" r="1.3" />
      </g>
    </>
  );
}

function Reef() {
  return (
    <>
      <path d="M8 34c2-10 6-18 14-22 8-4 16-2 20 4-6 0-11 2-14 7-3 5-1 10 2 13-8 3-18 2-22-2z" fill="#063F47" />
      <path d="M14 30c2-7 6-12 12-15" stroke="#7fd4dd" strokeWidth="1.6" strokeLinecap="round" fill="none" opacity="0.8" />
      <circle cx="30" cy="16" r="2" fill="#1f8a95" />
    </>
  );
}

const DRAWINGS: Record<ThemeId, () => React.JSX.Element> = {
  booktion: Booktions,
  cilek: Strawberry,
  kurbaga: Frog,
  at: Horse,
  gokyuzu: Sky,
  karanlik: Moon,
  gul: Rose,
  ates: Fire,
  pembik: Heart,
  arcade: Arcade,
  gameboy: Gameboy,
  terminal: Terminal,
  hasat: Fig,
  zeytin: Olive,
  kiraz: Cherry,
  menekse: Violet,
  orman: Forest,
  lacivert: Navy,
  incir: Fig,
  resif: Reef,
};

export default function ThemeIcon({ id, className = "h-6 w-6" }: { id: ThemeId; className?: string }) {
  const Drawing = DRAWINGS[id];
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className}>
      <Drawing />
    </svg>
  );
}
