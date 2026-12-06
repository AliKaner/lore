"use client";

import { useEffect, useState } from "react";

// The desk's mascot: a small owl in the theme's own accent/caramel, so it
// recolors with every palette the same way the wordmark's dot does. Idle,
// it just perches (reusing .anim-float/.anim-blink); mode="fly-in" has it
// land once, for the moment right after signing in.
export default function Owl({
  size = 36,
  mode = "idle",
  className = "",
}: {
  size?: number | string;
  mode?: "idle" | "fly-in";
  className?: string;
}) {
  const [landed, setLanded] = useState(mode !== "fly-in");

  useEffect(() => {
    if (mode !== "fly-in") return;
    const timer = window.setTimeout(() => setLanded(true), 900);
    return () => window.clearTimeout(timer);
  }, [mode]);

  const flying = mode === "fly-in" && !landed;

  return (
    <span
      aria-hidden="true"
      className={`inline-block shrink-0 ${flying ? "owl-fly-in" : "anim-float"} ${className}`}
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 100 100" width="100%" height="100%">
        <ellipse className={flying ? "owl-wing" : ""} cx="21" cy="60" rx="11" ry="17" fill="var(--accent)" />
        <ellipse className={flying ? "owl-wing" : ""} cx="79" cy="60" rx="11" ry="17" fill="var(--accent)" />
        <ellipse cx="50" cy="56" rx="34" ry="38" fill="var(--accent)" />
        <path d="M24 30 L34 14 L40 32 Z" fill="var(--accent)" />
        <path d="M76 30 L66 14 L60 32 Z" fill="var(--accent)" />
        <ellipse cx="50" cy="78" rx="16" ry="14" fill="var(--surface)" />
        <rect x="45" y="44" width="10" height="6" rx="3" fill="var(--caramel)" />
        <circle cx="35" cy="46" r="14" fill="var(--surface)" stroke="var(--caramel)" strokeWidth="5" />
        <circle cx="65" cy="46" r="14" fill="var(--surface)" stroke="var(--caramel)" strokeWidth="5" />
        <circle className="anim-blink" cx="35" cy="46" r="5" fill="var(--foreground)" />
        <circle className="anim-blink" cx="65" cy="46" r="5" fill="var(--foreground)" />
        <path d="M46 56 L54 56 L50 64 Z" fill="var(--caramel-strong)" />
      </svg>
    </span>
  );
}
