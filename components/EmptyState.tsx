import type { ReactNode } from "react";
import { OwlFrame, type FrameName } from "@/components/Owl";

export type EmptyArt = "locked" | "lost" | "blank" | "cast";

const delay = (seconds: number) => ({ animationDelay: `${seconds}s` });

// The mascot, posed to say what the page says, with one small prop beside it:
// a blank page for "nothing yet", a question mark for "this doesn't exist", a
// padlock for "sign in", a speech bubble for a cast still to be named.
const POSES: Record<EmptyArt, FrameName> = {
  blank: "read",
  lost: "think",
  locked: "idle",
  cast: "wave-a",
};

function Prop({ variant }: { variant: EmptyArt }) {
  const stroke = { stroke: "var(--caramel)", strokeWidth: 2.2, strokeLinecap: "round", strokeLinejoin: "round", fill: "none" } as const;
  return (
    <svg
      viewBox="0 0 56 56"
      aria-hidden="true"
      className="anim-pop absolute -right-12 top-1 h-14 w-14 overflow-visible sm:-right-14 sm:h-16 sm:w-16"
      style={delay(0.6)}
    >
      {variant === "blank" && (
        <>
          <rect x="10" y="6" width="36" height="44" rx="5" {...stroke} strokeDasharray="4 5" />
          <path d="M28 20 V36 M20 28 H36" {...stroke} />
        </>
      )}
      {variant === "lost" && (
        <>
          <circle cx="28" cy="28" r="22" {...stroke} strokeDasharray="3 6" />
          <path d="M21 22 a7 7 0 1 1 10 6.2 c-2.4 1.3 -3 2.6 -3 5" {...stroke} />
          <circle cx="28" cy="41" r="1.6" fill="var(--caramel)" />
        </>
      )}
      {variant === "locked" && (
        <>
          <rect x="10" y="24" width="36" height="28" rx="5" fill="var(--surface)" stroke="var(--caramel)" strokeWidth="2.2" />
          <path d="M17 24 V18 a11 11 0 0 1 22 0 V24" {...stroke} />
          <circle cx="28" cy="36" r="3.2" fill="var(--caramel)" />
          <path d="M28 38 V44" {...stroke} />
        </>
      )}
      {variant === "cast" && (
        <>
          <path d="M8 10 H48 a4 4 0 0 1 4 4 V32 a4 4 0 0 1 -4 4 H24 L14 46 V36 H8 a4 4 0 0 1 -4 -4 V14 a4 4 0 0 1 4 -4 Z" fill="var(--surface)" stroke="var(--caramel)" strokeWidth="2.2" strokeLinejoin="round" />
          <circle cx="18" cy="23" r="2.2" fill="var(--caramel)" />
          <circle cx="28" cy="23" r="2.2" fill="var(--caramel)" />
          <circle cx="38" cy="23" r="2.2" fill="var(--caramel)" />
        </>
      )}
    </svg>
  );
}

function Art({ variant, compact }: { variant: EmptyArt; compact: boolean }) {
  return (
    <div className="relative">
      <OwlFrame
        frame={POSES[variant]}
        book={variant === "blank"}
        blink
        className={`anim-pop w-auto ${compact ? "h-24 sm:h-28" : "h-32 sm:h-40"}`}
      />
      <Prop variant={variant} />
    </div>
  );
}
// The one way Booktions shows "nothing here yet", "you need to sign in" or
// "this doesn't exist": centred in the page, with a picture, a plain
// sentence and a way forward — never a lone line of grey text.
export default function EmptyState({
  art = "blank",
  eyebrow,
  title,
  children,
  actions,
  compact = false,
}: {
  art?: EmptyArt;
  eyebrow?: string;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  compact?: boolean;
}) {
  return (
    <section
      className={`relative mx-auto flex animate-[item-in_0.45s_cubic-bezier(0.22,1,0.36,1)_backwards] flex-col items-center overflow-hidden text-center ${
        compact
          ? "max-w-md py-6"
          : "my-[clamp(1.5rem,calc((100vh-560px-10rem)/2),14rem)] min-h-[min(62vh,560px)] max-w-xl justify-center rounded-2xl border border-border bg-surface px-6 py-14 shadow-[0_1px_0_rgba(15,25,57,0.03),0_24px_60px_-32px_rgba(15,25,57,0.25)] sm:px-14"
      }`}
    >
      {!compact && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,transparent,var(--caramel),transparent)] opacity-70"
        />
      )}
      <Art variant={art} compact={compact} />
      {eyebrow && (
        <p className={`anim-rise ${compact ? "mt-5" : "mt-8"} text-xs font-semibold uppercase tracking-[0.16em] text-sapphire`}>
          {eyebrow}
        </p>
      )}
      <h2
        className={`anim-rise font-display text-3xl leading-tight text-foreground sm:text-[2.1rem] ${
          eyebrow ? "mt-2" : compact ? "mt-5" : "mt-8"
        }`}
        style={delay(0.08)}
      >
        {title}
      </h2>
      {children && (
        <div className="anim-rise mt-3 max-w-md leading-relaxed text-muted" style={delay(0.16)}>
          {children}
        </div>
      )}
      {actions && (
        <div
          className={`anim-rise ${compact ? "mt-5" : "mt-7"} flex flex-wrap items-center justify-center gap-x-3 gap-y-3`}
          style={delay(0.24)}
        >
          {actions}
        </div>
      )}
    </section>
  );
}
