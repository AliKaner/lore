import "@testing-library/jest-dom/vitest";
import { createElement, type AnchorHTMLAttributes, type ReactNode } from "react";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { fake } from "@/components/testing/convex";
import { navigation, resetRouter, router } from "@/components/testing/router";

// Convex hooks read from the in-memory registry (components/testing/convex.ts).
vi.mock("convex/react", async () => {
  const mod = await import("@/components/testing/convex");
  return {
    ...mod,
    Authenticated: ({ children }: { children: ReactNode }) => (mod.useConvexAuth().isAuthenticated ? children : null),
    Unauthenticated: ({ children }: { children: ReactNode }) => {
      const state = mod.useConvexAuth();
      return !state.isLoading && !state.isAuthenticated ? children : null;
    },
    AuthLoading: ({ children }: { children: ReactNode }) => (mod.useConvexAuth().isLoading ? children : null),
  };
});

// The router is a set of spies; Link is a plain anchor.
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => navigation.pathname,
  useSearchParams: () => new URLSearchParams(navigation.search),
  useParams: () => ({}),
  redirect: vi.fn(),
  notFound: vi.fn(),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) => {
    // Next-only props are not DOM attributes.
    const dom = Object.fromEntries(Object.entries(rest).filter(([key]) => !["prefetch", "replace", "scroll"].includes(key)));
    return createElement("a", { href: String(href), ...dom }, children);
  },
}));

// jsdom has no matchMedia; the app only asks it about colour scheme and motion.
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  onchange: null,
  dispatchEvent: () => false,
})) as typeof window.matchMedia;

// jsdom does no layout: a ResizeObserver reports once on observe, and elements
// have the size tests give them through `layout()` (see testing/layout.ts).
globalThis.ResizeObserver ??= class {
  constructor(private callback: () => void) {}
  observe() {
    this.callback();
  }
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.hasPointerCapture ??= () => false;

// Testing Library only advances fake timers around its async helpers when it
// finds Jest's global; without this shim vitest's fake timers hang `user.*`.
Object.assign(globalThis, { jest: { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) } });

beforeEach(() => {
  fake.reset();
  resetRouter();
  window.localStorage.clear();
  document.cookie = "booktion-dil=; max-age=0";
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
