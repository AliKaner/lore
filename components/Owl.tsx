import { useId, type CSSProperties } from "react";

// The Booktions mascot, drawn inline so its colours follow the active theme:
// every part is painted through the --owl-* variables set in globals.css
// (.owl-svg), which are fed from the theme tokens. One parametric drawing
// covers all of the design kit's frames (idle … side-b).

export type FrameName =
  | "idle"
  | "blink"
  | "talk"
  | "explain"
  | "point"
  | "think"
  | "read"
  | "happy"
  | "surprised"
  | "wink"
  | "wave-a"
  | "wave-b"
  | "celebrate"
  | "fly-a"
  | "fly-b"
  | "side-a"
  | "side-b";

type Eye = "open" | "closed" | "happy" | "wide";
// x, y, rotation (deg), scale
type Wing = [number, number, number, number];
type Spec = {
  l?: Eye;
  r?: Eye;
  look?: [number, number];
  hl?: [number, number];
  mouth?: "talk" | "o";
  wl?: Wing;
  wr?: Wing;
  behind?: boolean;
  lift?: number;
  side?: boolean;
};

const REST_L: Wing = [50, 128, 0, 1];
const REST_R: Wing = [150, 128, 0, 1];
const UP_L: Wing = [46, 138, -145, 0.95];
const UP_R: Wing = [154, 138, -145, 0.95];
const FLAP_L: Wing = [48, 136, -35, 0.95];
const FLAP_R: Wing = [152, 136, -35, 0.95];

const SPECS: Record<FrameName, Spec> = {
  idle: {},
  blink: { l: "closed", r: "closed" },
  talk: { mouth: "talk" },
  explain: { mouth: "talk", wr: UP_R },
  point: { look: [4, 0], wr: [154, 138, -98, 0.82] },
  think: { look: [5, -8] },
  read: { look: [0, 8] },
  happy: { l: "happy", r: "happy", mouth: "talk" },
  surprised: { l: "wide", r: "wide", mouth: "o" },
  wink: { l: "open", r: "happy", mouth: "talk" },
  "wave-a": { wr: [154, 138, -110, 0.95] },
  "wave-b": { wr: [154, 138, -150, 0.95] },
  celebrate: { l: "happy", r: "happy", mouth: "talk", wl: UP_L, wr: UP_R, lift: -14 },
  "fly-a": { behind: true, wl: UP_L, wr: UP_R },
  "fly-b": { wl: FLAP_L, wr: FLAP_R },
  "side-a": { behind: true, side: true, wl: UP_L, wr: [154, 138, -145, 0.62] },
  "side-b": { side: true, wl: FLAP_L, wr: [152, 136, -35, 0.62] },
};

const BODY = "M100 32 C140 32 158 58 157 90 C166 126 162 168 140 192 Q100 212 60 192 C38 168 34 126 43 90 C42 58 60 32 100 32 Z";
const FACE = "M100 80 C88 63 57 61 47.5 81 C40 101 58 125 100 143 C142 125 160 101 152.5 81 C143 61 112 63 100 80 Z";
const WING = "M-11 0 C-15 20 -12 44 -1 58 C3 63 9 61 11 54 C16 36 15 16 11 2 C7 -6 -7 -6 -11 0 Z";
const BEAK_CLOSED = "M95 121 Q100 119.4 105 121 L101.2 130.5 Q100 132.6 98.8 130.5 Z";
const BEAK_TALK = "M95 118.6 Q100 117 105 118.6 L101.2 126.4 Q100 128.4 98.8 126.4 Z";
const BEAK_O = "M95 118.6 Q100 117 105 118.6 L101.2 125.4 Q100 127.4 98.8 125.4 Z";
const MOUTH = "M96.5 126 Q100 124.5 103.5 126 Q103 132.5 100 133 Q97 132.5 96.5 126 Z";

const FRAME_VIEWBOX = "-6 12 212 222";
// The same drawing with the empty margin trimmed, for the wordmark's slot.
const CROP_VIEWBOX = "34 28 132 186";
// With room above the head for the crown.
const CROWN_VIEWBOX = "-6 -6 212 240";
const CROWN_CROP_VIEWBOX = "34 -4 132 218";

function wingTransform(w: Wing, left: boolean) {
  const [x, y, rot, scale] = w;
  return `translate(${x} ${y})${left ? " scale(-1 1)" : ""}${rot ? ` rotate(${rot})` : ""} scale(${scale})`;
}

function EyeShape({ kind, cx, cy, dx, dy, hl }: {
  kind: Eye;
  cx: number;
  cy: number;
  dx: number;
  dy: number;
  hl: [number, number];
}) {
  if (kind === "closed") {
    return (
      <path
        className="o-eye-s"
        d={`M${cx - 12} ${cy + 1} Q${cx} ${cy + 8} ${cx + 12} ${cy + 1}`}
        fill="none"
        strokeWidth={5}
        strokeLinecap="round"
      />
    );
  }
  if (kind === "happy") {
    return (
      <path
        className="o-eye-s"
        d={`M${cx - 12} ${cy + 5} Q${cx} ${cy - 9} ${cx + 12} ${cy + 5}`}
        fill="none"
        strokeWidth={5}
        strokeLinecap="round"
      />
    );
  }
  const wide = kind === "wide";
  const r = wide ? 7 : 11;
  const hr = wide ? 2.29 : 3.6;
  const off = wide ? 2.42 : 3.8;
  return (
    <>
      <circle className="o-eye" cx={cx + dx} cy={cy + dy} r={r} />
      <circle className="o-highlight" cx={cx + hl[0] + off} cy={cy + hl[1] - off} r={hr} />
    </>
  );
}

export function OwlFrame({
  frame = "idle",
  book = false,
  crop = false,
  blink = false,
  crown = false,
  className = "",
  style,
}: {
  frame?: FrameName;
  // The sapphire book the intro's owl sits on (the other frames perch bare).
  book?: boolean;
  // Trim the margin so the owl fills its box (used inline with text).
  crop?: boolean;
  // Loop a slow CSS blink; for owls that stay put (the logo).
  blink?: boolean;
  // A golden crown on the head: the Plus owl.
  crown?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const clipId = useId();
  const spec = SPECS[frame];
  const look = spec.look ?? (spec.side ? [-7, 1] : [0, 0]);
  const hl = spec.hl ?? (spec.side ? [0, 0] : look);
  const l = spec.l ?? "open";
  const r = spec.r ?? "open";
  const wl = spec.wl ?? REST_L;
  const wr = spec.wr ?? REST_R;
  const wings = (
    <>
      <g transform={wingTransform(wl, true)}>
        <path className="o-wing" d={WING} />
      </g>
      <g transform={wingTransform(wr, false)}>
        <path className="o-wing" d={WING} />
      </g>
    </>
  );
  const beak =
    spec.mouth === "talk" ? (
      <>
        <path className="o-eye" d={MOUTH} />
        <path className="o-accent" d={BEAK_TALK} />
      </>
    ) : spec.mouth === "o" ? (
      <>
        <ellipse className="o-eye" cx={100} cy={129} rx={4.2} ry={5.4} />
        <path className="o-accent" d={BEAK_O} />
      </>
    ) : (
      <path className="o-accent" d={BEAK_CLOSED} transform={spec.side ? "translate(-4 0)" : undefined} />
    );
  return (
    <svg
      viewBox={crown ? (crop ? CROWN_CROP_VIEWBOX : CROWN_VIEWBOX) : crop ? CROP_VIEWBOX : FRAME_VIEWBOX}
      className={`owl-svg ${blink ? "owl-blink" : ""} ${className}`}
      style={style}
      aria-hidden="true"
      focusable="false"
    >
      {book && (
        <g>
          <rect className="o-book" x={38} y={201} width={124} height={12} rx={4} />
          <path className="o-ribbon" d="M134 209 H141 V226 L137.5 222.5 L134 226 Z" />
        </g>
      )}
      <g transform={spec.lift ? `translate(0 ${spec.lift})` : undefined}>
        <g>
          <rect className="o-accent" x={76} y={193} width={16} height={10} rx={5} />
          <rect className="o-accent" x={108} y={193} width={16} height={10} rx={5} />
        </g>
        {spec.behind && wings}
        <path className="o-body" d={BODY} />
        <clipPath id={clipId}>
          <path d={BODY} />
        </clipPath>
        <g clipPath={`url(#${clipId})`}>
          <ellipse className="o-face" cx={100} cy={186} rx={33} ry={32} />
        </g>
        {!spec.behind && wings}
        <path className="o-face" d={FACE} />
        <g transform="translate(49.16 76.22) scale(.82)">
          <circle className="o-face" cx={29} cy={29} r={24.7} />
          <circle className="o-face" cx={95} cy={29} r={24.7} />
          <g className={blink ? "owl-eyes-open" : undefined}>
            <EyeShape kind={l} cx={31} cy={31} dx={look[0]} dy={look[1]} hl={hl} />
            <EyeShape kind={r} cx={93} cy={31} dx={look[0]} dy={look[1]} hl={hl} />
          </g>
          {blink && (
            <g className="owl-eyes-closed">
              <EyeShape kind="closed" cx={31} cy={31} dx={0} dy={0} hl={[0, 0]} />
              <EyeShape kind="closed" cx={93} cy={31} dx={0} dy={0} hl={[0, 0]} />
            </g>
          )}
          <g fill="none" strokeWidth={8.4}>
            <circle className="o-accent-s" cx={29} cy={29} r={24.7} />
            <circle className="o-accent-s" cx={95} cy={29} r={24.7} />
            <path className="o-accent-s" d="M52.6 24 Q62 15.5 71.4 24" strokeWidth={6.4} strokeLinecap="round" />
          </g>
        </g>
        {beak}
        {crown && (
          <g>
            <path d="M72 38 L66 10 L84 24 L100 4 L116 24 L134 10 L128 38 Z" fill="#e3af64" stroke="#8f6220" strokeWidth={3} strokeLinejoin="round" />
            <path d="M72 38 L128 38" stroke="#8f6220" strokeWidth={3} strokeLinecap="round" />
            <rect x={72} y={31} width={56} height={8} rx={2.5} fill="#f6d58f" stroke="#8f6220" strokeWidth={2.4} />
            <circle cx={66} cy={10} r={4.2} fill="#d6453d" stroke="#8f6220" strokeWidth={2} />
            <circle cx={100} cy={4} r={4.8} fill="#3f6fd9" stroke="#8f6220" strokeWidth={2} />
            <circle cx={134} cy={10} r={4.2} fill="#d6453d" stroke="#8f6220" strokeWidth={2} />
          </g>
        )}
      </g>
    </svg>
  );
}

// The owl's colours for a theme other than the active one (the theme picker
// shows each theme's own owl): derived from the theme's swatch — page,
// accent, highlight — the same way .owl-svg derives them from the tokens.
export function owlThemeStyle(swatch: [string, string, string], scheme: "light" | "dark" | "system"): CSSProperties {
  const [page, accent, highlight] = swatch;
  const dark = scheme === "dark";
  const mix = (a: string, pct: number, b: string) => `color-mix(in srgb, ${a} ${pct}%, ${b})`;
  const vars = dark
    ? {
        "--owl-body": mix(page, 74, "#fff"),
        "--owl-wing": mix(page, 58, "#fff"),
        "--owl-face": mix(highlight, 16, "#fff"),
        "--owl-accent": accent,
        "--owl-eye": page,
        "--owl-book": mix(page, 82, "#000"),
        "--owl-ribbon": accent,
      }
    : {
        "--owl-body": accent,
        "--owl-wing": mix(accent, 78, "#000"),
        "--owl-face": page,
        "--owl-accent": highlight,
        "--owl-eye": mix(accent, 45, "#000"),
        "--owl-book": mix(accent, 78, "#000"),
        "--owl-ribbon": highlight,
      };
  return vars as CSSProperties;
}

// The owl that lives in the wordmark's slot: perched, blinking now and then.
export default function Owl({ className = "" }: { className?: string }) {
  return <OwlFrame frame="idle" crop blink className={className} />;
}
