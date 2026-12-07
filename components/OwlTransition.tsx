"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { OwlFrame, type FrameName } from "@/components/Owl";
import { boxOf, flightFrame, flightKeyframes, type Box } from "@/lib/owlFlight";

// The owl's trip between two pages. It lifts off, flies to the middle of the
// screen while the whole page turns one flat colour, and only then does the
// address change; behind the colour the next page loads while the owl waits,
// flapping. When it is ready the owl flies to its slot in the new page's
// logo and the colour lifts. The layer lives above the router, so it stays
// put while the page underneath changes.

type Start = (from: Element, href: string) => void;
type Leave = (action: () => Promise<unknown>, href: string) => Promise<void>;
type Api = { start: Start; leave: Leave };
const Context = createContext<Api | null>(null);

function useApi(): Api {
  const api = useContext(Context);
  if (!api) throw new Error("The owl transition needs OwlTransitionProvider");
  return api;
}

// Takes off from `from` (the owl's perch) and ends up in the logo of `href`.
export function useOwlTransition(): Start {
  return useApi().start;
}

// Covers the screen, runs the action (signing out), then goes to `href`.
export function useOwlLeave(): Leave {
  return useApi().leave;
}

type Phase = "idle" | "cover" | "loading" | "land";

const COVER_MS = 450;
const TAKEOFF_MS = 750;
const LAND_MS = 850;
const MIN_LOADING_MS = 450;
const GIVE_UP_MS = 8000;
const LEAVE_WAIT_MS = 3000;
const CENTER_W = 132;
const CENTER_H = Math.round((CENTER_W * 222) / 212);
const FLAP_MS = 140;

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function OwlTransitionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [phase, setPhase] = useState<Phase>("idle");
  const [covered, setCovered] = useState(false);
  const [frame, setFrame] = useState<FrameName>("fly-a");
  const flierRef = useRef<HTMLDivElement>(null);
  const origin = useRef("");
  const timers = useRef<number[]>([]);
  const flap = useRef(0);
  const loadingSince = useRef(0);
  const maxWait = useRef(GIVE_UP_MS);
  const phaseRef = useRef<Phase>("idle");

  const go = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);
  const later = useCallback((ms: number, fn: () => void) => {
    timers.current.push(window.setTimeout(fn, ms));
  }, []);
  const stopFlap = useCallback(() => {
    window.clearInterval(flap.current);
    flap.current = 0;
  }, []);
  // Hovering in the middle: the wings keep beating.
  const hover = useCallback(() => {
    stopFlap();
    let up = true;
    flap.current = window.setInterval(() => {
      up = !up;
      setFrame(up ? "fly-a" : "fly-b");
    }, FLAP_MS);
  }, [stopFlap]);

  const finish = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
    stopFlap();
    document.documentElement.removeAttribute("data-owl-transit");
    setCovered(false);
    go("idle");
  }, [go, stopFlap]);

  useEffect(() => () => finish(), [finish]);

  const start = useCallback<Start>(
    (fromEl, href) => {
      if (phaseRef.current !== "idle") return;
      if (reduced()) {
        router.push(href);
        return;
      }
      origin.current = pathname;
      // The new page's own logo owl stays hidden until this one lands in it.
      document.documentElement.setAttribute("data-owl-transit", "");
      const from = boxOf(fromEl);
      go("cover");
      // The layer mounts first, then the colour fades in on the next frame.
      later(30, () => {
        const flier = flierRef.current;
        if (!flier) return;
        setCovered(true);
        const middle: Box = {
          x: window.innerWidth / 2 - CENTER_W / 2,
          y: window.innerHeight / 2 - CENTER_H / 2,
          w: CENTER_W,
          h: CENTER_H,
        };
        flier.style.width = `${from.w}px`;
        flier.style.height = `${from.h}px`;
        flier.style.visibility = "visible";
        const began = performance.now();
        setFrame("fly-a");
        flap.current = window.setInterval(() => setFrame(flightFrame(performance.now() - began, TAKEOFF_MS)), 90);
        const flight = flier.animate(flightKeyframes(from, middle, 0.18), { duration: TAKEOFF_MS, easing: "linear", fill: "forwards" });
        flight.onfinish = () => {
          // The screen is one colour and the owl is in the middle: now the
          // address changes, and the owl waits for the page behind.
          flier.style.width = `${middle.w}px`;
          flier.style.height = `${middle.h}px`;
          flier.style.transform = `translate(${middle.x}px, ${middle.y}px)`;
          flight.cancel();
          loadingSince.current = performance.now();
          maxWait.current = GIVE_UP_MS;
          go("loading");
          hover();
          router.push(href);
        };
      });
      later(GIVE_UP_MS + TAKEOFF_MS, () => {
        if (phaseRef.current !== "idle") finish();
      });
    },
    [router, pathname, go, later, hover, finish],
  );

  // Leaving the signed-in pages (signing out): the screen turns one colour
  // with the owl waiting in the middle, the action runs, the page changes,
  // and the owl lands in the new page's logo.
  const leave = useCallback<Leave>(
    async (action, href) => {
      if (phaseRef.current !== "idle") return;
      if (reduced()) {
        await action().catch(() => undefined);
        router.replace(href);
        return;
      }
      document.documentElement.setAttribute("data-owl-transit", "");
      go("cover");
      later(30, () => {
        const flier = flierRef.current;
        if (!flier) return;
        setCovered(true);
        const x = window.innerWidth / 2 - CENTER_W / 2;
        const y = window.innerHeight / 2 - CENTER_H / 2;
        flier.style.width = `${CENTER_W}px`;
        flier.style.height = `${CENTER_H}px`;
        flier.style.transform = `translate(${x}px, ${y}px)`;
        flier.style.visibility = "visible";
        hover();
      });
      later(GIVE_UP_MS + TAKEOFF_MS, () => {
        if (phaseRef.current !== "idle") finish();
      });
      const covered = Promise.withResolvers<void>();
      window.setTimeout(covered.resolve, 30 + COVER_MS);
      await covered.promise;
      await action().catch(() => undefined);
      const target = new URL(href, window.location.origin).pathname;
      // Already there (same path): the colour still lifts after a short wait.
      origin.current = target === pathname ? "__same__" : pathname;
      loadingSince.current = performance.now();
      // The page left for is a plain one (the front page): don't wait long.
      maxWait.current = LEAVE_WAIT_MS;
      go("loading");
      router.replace(href);
    },
    [router, pathname, go, later, hover, finish],
  );

  // Loading → landing: the new page is in place, with its logo, and nothing
  // on it is still loading.
  useEffect(() => {
    if (phase !== "loading" || pathname === origin.current) return;
    let frameId = 0;
    let calm = 0;
    const slotOf = () =>
      Array.from(document.querySelectorAll<HTMLElement>("header [data-owl-slot]")).find((el) => el.getBoundingClientRect().width > 0) ?? null;

    function land(slot: HTMLElement | null) {
      const flier = flierRef.current;
      go("land");
      stopFlap();
      setCovered(false);
      if (!flier || !slot) {
        // A page without a logo: the owl just fades as the colour lifts.
        if (flier) {
          flier.style.transition = "opacity 400ms ease-out";
          flier.style.opacity = "0";
        }
        later(COVER_MS, finish);
        return;
      }
      const centre = boxOf(flier);
      const spot = boxOf(slot);
      // The slot shows a trimmed owl; scale the full frame so the bird matches.
      const k = spot.h / 186;
      const to: Box = {
        x: spot.x + spot.w / 2 - 106 * k,
        y: spot.y + spot.h / 2 - 111 * k,
        w: 212 * k,
        h: 222 * k,
      };
      flier.style.transform = "";
      const began = performance.now();
      flap.current = window.setInterval(() => setFrame(flightFrame(performance.now() - began, LAND_MS)), 90);
      const flight = flier.animate(flightKeyframes(centre, to, 0.16), { duration: LAND_MS, easing: "linear", fill: "forwards" });
      flight.onfinish = () => {
        flier.style.visibility = "hidden";
        flight.cancel();
        // The logo's own owl takes over where the flier stood.
        finish();
      };
    }

    const ready = () => {
      frameId = 0;
      const waited = performance.now() - loadingSince.current;
      const busy = document.querySelector("main .animate-pulse") !== null;
      calm = busy ? 0 : calm + 1;
      if ((calm > 8 && waited > MIN_LOADING_MS) || waited > maxWait.current) {
        land(slotOf());
        return;
      }
      frameId = window.setTimeout(ready, 16);
    };
    frameId = window.setTimeout(ready, 16);
    return () => window.clearTimeout(frameId);
  }, [phase, pathname, go, later, stopFlap, finish]);
  const api = useMemo<Api>(() => ({ start, leave }), [start, leave]);

  return (
    <Context.Provider value={api}>
      {children}
      {phase !== "idle" && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[100]">
          <div
            className="absolute inset-0 bg-background transition-opacity ease-out"
            style={{ opacity: covered ? 1 : 0, transitionDuration: `${COVER_MS}ms` }}
          />
          <div ref={flierRef} className="invisible fixed left-0 top-0 will-change-transform" style={{ transformOrigin: "50% 50%" }}>
            <OwlFrame frame={frame} className="size-full" />
          </div>
        </div>
      )}
    </Context.Provider>
  );
}
