// The owl's flight between two spots on the page, after the design kit's
// prototype: a quadratic Bézier path sampled into 41 Web Animations
// keyframes, with bank/pitch, a turn toward the side view, a little bob,
// and a wing-flap frame swap every 90ms.

import type { FrameName } from "@/components/Owl";

export type Box = { x: number; y: number; w: number; h: number };

const SAMPLES = 40;
const MARGIN = 14;
const FLAP_MS = 90;

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function flightKeyframes(from: Box, to: Box, lift: number): Keyframe[] {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const p0 = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
  const p2 = { x: to.x + to.w / 2, y: to.y + to.h / 2 };
  const dx = p2.x - p0.x;
  const dist = Math.hypot(dx, p2.y - p0.y);
  const face = dx < 0 ? 1 : -1; // the frames look left
  const s1 = to.w / from.w;
  // The arc's apex stays on screen: half the owl's height plus a margin.
  const halfH = Math.max(from.h, to.h) / 2;
  const peakMin = halfH + MARGIN;
  let p1y = Math.min(p0.y, p2.y) - dist * lift;
  // A quadratic's apex is halfway between the end points and the control point.
  const apex = (Math.min(p0.y, p2.y) + p1y) / 2;
  if (apex < peakMin) p1y += (peakMin - apex) * 2;
  const p1 = { x: (p0.x + p2.x) / 2, y: p1y };

  const frames: Keyframe[] = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const t = i / SAMPLES;
    const e = easeInOutCubic(t);
    const u = 1 - e;
    let x = u * u * p0.x + 2 * u * e * p1.x + e * e * p2.x;
    let y = u * u * p0.y + 2 * u * e * p1.y + e * e * p2.y;
    // Tangent of the path, for the bank angle.
    const tx = 2 * u * (p1.x - p0.x) + 2 * e * (p2.x - p1.x);
    const ty = 2 * u * (p1.y - p0.y) + 2 * e * (p2.y - p1.y);
    const turn = Math.sin(Math.PI * Math.min(1, t * 1.15));
    const pitch = clamp((Math.atan2(ty, Math.abs(tx) || 1) * 180) / Math.PI, -26, 26);
    const s = 1 + (s1 - 1) * t;
    const w = from.w * s;
    const h = from.h * s;
    y += Math.sin(t * 9 * Math.PI) * 3 * turn * s;
    x = clamp(x, w / 2 + MARGIN, Math.max(w / 2 + MARGIN, vw - w / 2 - MARGIN));
    y = clamp(y, h / 2 + MARGIN, Math.max(h / 2 + MARGIN, vh - h / 2 - MARGIN));
    const sx = (1 - 0.18 * turn) * face;
    frames.push({
      offset: t,
      transform: `translate(${x - from.w / 2}px, ${y - from.h / 2}px) rotate(${-pitch * face * turn}deg) scale(${s * sx}, ${s})`,
    });
  }
  return frames;
}

// The wing frame for a moment in the flight: front-on at take-off and
// landing, side-on in between; flapping up/down every FLAP_MS.
export function flightFrame(elapsed: number, duration: number): FrameName {
  const t = elapsed / duration;
  const up = Math.floor(elapsed / FLAP_MS) % 2 === 0;
  if (t < 0.12 || t > 0.86) return up ? "fly-a" : "fly-b";
  return up ? "side-a" : "side-b";
}

export function boxOf(el: Element): Box {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}
