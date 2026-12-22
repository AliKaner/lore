import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { themeValidator, FREE_THEMES } from "@/convex/themes";
import {
  DEFAULT_THEME,
  THEME_BOOT_SCRIPT,
  THEME_STORAGE_KEY,
  MODE_STORAGE_KEY,
  THEMES,
  applyTheme,
  isPremiumTheme,
  isThemeId,
  storeTheme,
  storedTheme,
  type ThemeId,
} from "@/lib/themes";
import { fakeStorage, stubWindow } from "@/lib/test-utils/fakeBrowser";

const css = readFileSync(path.resolve(__dirname, "../app/globals.css"), "utf8");

describe("theme catalog", () => {
  test("the picker lists exactly the themes the server accepts", () => {
    const server = themeValidator.members.map((m) => (m as unknown as { value: string }).value).sort();
    expect(THEMES.map((t) => t.id).sort()).toEqual(server);
  });

  test("ids are unique and the default is a listed theme that follows the system", () => {
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
    const def = THEMES.find((t) => t.id === DEFAULT_THEME)!;
    expect(def.scheme).toBe("system");
    // Only the default follows the system; every other theme is fixed.
    expect(THEMES.filter((t) => t.scheme === "system").map((t) => t.id)).toEqual([DEFAULT_THEME]);
  });

  test("each swatch is three hex colours and labels are unique", () => {
    for (const theme of THEMES) {
      expect(theme.swatch).toHaveLength(3);
      for (const colour of theme.swatch) expect(colour).toMatch(/^#[0-9a-f]{6}$/iu);
      expect(theme.label.trim()).not.toBe("");
    }
    expect(new Set(THEMES.map((t) => t.label)).size).toBe(THEMES.length);
  });

  test("the picker's swatch agrees with the scheme: dark themes have a dark page", () => {
    const luminance = (hex: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    for (const theme of THEMES) {
      if (theme.scheme === "dark") expect(luminance(theme.swatch[0]), theme.id).toBeLessThan(0.3);
      if (theme.scheme === "light") expect(luminance(theme.swatch[0]), theme.id).toBeGreaterThan(0.6);
    }
  });

  test("every theme but the default has a palette in globals.css", () => {
    for (const theme of THEMES) {
      const has = css.includes(`:root[data-theme="${theme.id}"]`);
      expect(has, theme.id).toBe(theme.id !== DEFAULT_THEME);
    }
  });

  test("the free themes are the default and the dark one; everything else is premium", () => {
    expect([...FREE_THEMES].sort()).toEqual(["booktion", "karanlik"]);
    for (const theme of THEMES) expect(isPremiumTheme(theme.id)).toBe(!FREE_THEMES.includes(theme.id));
  });

  test("isThemeId accepts catalog ids only", () => {
    for (const theme of THEMES) expect(isThemeId(theme.id)).toBe(true);
    for (const bad of ["", "Booktion", "unknown", null, undefined, 3, {}, "__proto__", "constructor"]) expect(isThemeId(bad)).toBe(false);
  });
});

describe("stored theme", () => {
  afterEach(() => vi.unstubAllGlobals());

  test("round-trips every theme", () => {
    const { storage } = stubWindow();
    for (const theme of THEMES) {
      storeTheme(theme.id);
      expect(storage.data.get(THEME_STORAGE_KEY)).toBe(theme.id);
      expect(storedTheme()).toBe(theme.id);
    }
  });

  test("nothing stored, an unknown id, or blocked storage give the default", () => {
    stubWindow();
    expect(storedTheme()).toBe(DEFAULT_THEME);
    stubWindow(fakeStorage({ [THEME_STORAGE_KEY]: "neon-pink" }));
    expect(storedTheme()).toBe(DEFAULT_THEME);
    stubWindow(fakeStorage({ [THEME_STORAGE_KEY]: "cilek" }, { failing: true }));
    expect(storedTheme()).toBe(DEFAULT_THEME);
  });

  test("saving to blocked storage does not throw", () => {
    stubWindow(fakeStorage({}, { failing: true }));
    expect(() => storeTheme("ates")).not.toThrow();
  });
});

// A just-enough <html>.
function fakeRoot() {
  const attrs = new Map<string, string>();
  const vars = new Map<string, string>();
  const classes = new Set<string>();
  return {
    attrs,
    vars,
    classes,
    root: {
      setAttribute: (k: string, v: string) => void attrs.set(k, v),
      removeAttribute: (k: string) => void attrs.delete(k),
      getAttribute: (k: string) => attrs.get(k) ?? null,
      style: {
        setProperty: (k: string, v: string) => void vars.set(k, v),
        removeProperty: (k: string) => void vars.delete(k),
      },
      classList: { add: (c: string) => void classes.add(c), remove: (c: string) => void classes.delete(c) },
    },
  };
}

type Env = { dark?: boolean; reduceMotion?: boolean; storage?: ReturnType<typeof fakeStorage>; viewTransition?: boolean };

function setup({ dark = false, reduceMotion = false, storage = fakeStorage(), viewTransition = false }: Env = {}) {
  const dom = fakeRoot();
  const transitions: (() => void)[] = [];
  const document = {
    documentElement: dom.root,
    ...(viewTransition ? { startViewTransition: (fn: () => void) => void transitions.push(fn) } : {}),
  };
  const matchMedia = (query: string) => ({
    matches: query.includes("prefers-color-scheme") ? dark : query.includes("reduced-motion") ? reduceMotion : false,
  });
  vi.stubGlobal("document", document);
  stubWindow(storage, { matchMedia, innerWidth: 1000, innerHeight: 800, setTimeout: globalThis.setTimeout.bind(globalThis) });
  vi.stubGlobal("matchMedia", matchMedia);
  vi.stubGlobal("localStorage", storage);
  return { ...dom, transitions };
}

describe("applyTheme", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  test("the default theme has no data-theme and follows the system scheme", () => {
    const light = setup({ dark: false });
    applyTheme("booktion");
    expect(light.attrs.has("data-theme")).toBe(false);
    expect(light.attrs.get("data-scheme")).toBe("light");
    const dark = setup({ dark: true });
    applyTheme("booktion");
    expect(dark.attrs.get("data-scheme")).toBe("dark");
  });

  test("a chosen theme sets data-theme and its fixed scheme regardless of the system", () => {
    for (const theme of THEMES.filter((t) => t.id !== DEFAULT_THEME)) {
      for (const dark of [true, false]) {
        const env = setup({ dark });
        applyTheme(theme.id);
        expect(env.attrs.get("data-theme")).toBe(theme.id);
        expect(env.attrs.get("data-scheme")).toBe(theme.scheme);
      }
    }
  });

  test("an unknown id paints the default instead of throwing", () => {
    const env = setup();
    applyTheme("nope" as ThemeId);
    expect(env.attrs.has("data-theme")).toBe(false);
    expect(env.attrs.get("data-scheme")).toBe("light");
  });

  test("themes with their own type set the font variables, and moving off them clears the variables", () => {
    const env = setup();
    for (const id of ["arcade", "gameboy", "terminal"] as const) {
      applyTheme(id);
      expect(env.vars.get("--theme-body-font"), id).toContain("monospace");
      expect(env.vars.get("--theme-display-font"), id).toContain("monospace");
    }
    applyTheme("cilek");
    expect(env.vars.size).toBe(0);
  });

  test("fade adds a class for 400ms; no fade leaves the class alone", () => {
    vi.useFakeTimers();
    const env = setup();
    applyTheme("gul");
    expect(env.classes.has("theme-fade")).toBe(false);
    applyTheme("ates", { fade: true });
    expect(env.classes.has("theme-fade")).toBe(true);
    vi.advanceTimersByTime(399);
    expect(env.classes.has("theme-fade")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(env.classes.has("theme-fade")).toBe(false);
  });

  test("a click origin runs a view-transition wave sized to reach the farthest corner", () => {
    const env = setup({ viewTransition: true });
    applyTheme("ates", { origin: { x: 100, y: 100 } });
    // The paint is deferred to the transition callback.
    expect(env.attrs.has("data-theme")).toBe(false);
    expect(env.transitions).toHaveLength(1);
    expect(env.vars.get("--theme-wave-x")).toBe("100px");
    expect(env.vars.get("--theme-wave-y")).toBe("100px");
    expect(env.vars.get("--theme-wave-radius")).toBe(`${Math.ceil(Math.hypot(900, 700))}px`);
    env.transitions[0]();
    expect(env.attrs.get("data-theme")).toBe("ates");
  });

  test("no wave when the browser lacks view transitions, or the reader prefers reduced motion", () => {
    const noApi = setup({ viewTransition: false });
    applyTheme("ates", { origin: { x: 1, y: 1 } });
    expect(noApi.attrs.get("data-theme")).toBe("ates");
    expect(noApi.vars.has("--theme-wave-x")).toBe(false);

    const reduced = setup({ viewTransition: true, reduceMotion: true });
    applyTheme("ates", { origin: { x: 1, y: 1 } });
    expect(reduced.transitions).toHaveLength(0);
    expect(reduced.attrs.get("data-theme")).toBe("ates");
  });
});

describe("THEME_BOOT_SCRIPT (runs before paint) agrees with applyTheme", () => {
  afterEach(() => vi.unstubAllGlobals());

  function boot(storage: ReturnType<typeof fakeStorage>, dark: boolean) {
    const dom = fakeRoot();
    const run = new Function("document", "localStorage", "matchMedia", THEME_BOOT_SCRIPT);
    run({ documentElement: dom.root }, storage, () => ({ matches: dark }));
    return dom;
  }

  test("for every stored theme and either system scheme, the same attributes and variables result", () => {
    for (const theme of THEMES) {
      for (const dark of [false, true]) {
        const viaScript = boot(fakeStorage({ [THEME_STORAGE_KEY]: theme.id }), dark);
        const viaApply = setup({ dark });
        applyTheme(theme.id);
        expect(Object.fromEntries(viaScript.attrs)).toEqual(Object.fromEntries(viaApply.attrs));
        expect(Object.fromEntries(viaScript.vars)).toEqual(Object.fromEntries(viaApply.vars));
        vi.unstubAllGlobals();
      }
    }
  });

  test("a light or dark picked by hand boots the same as applyTheme, and only pins the default theme", () => {
    for (const theme of THEMES) {
      for (const mode of ["light", "dark", "bogus"]) {
        for (const dark of [false, true]) {
          const stored = { [THEME_STORAGE_KEY]: theme.id, [MODE_STORAGE_KEY]: mode };
          const viaScript = boot(fakeStorage(stored), dark);
          const viaApply = setup({ dark, storage: fakeStorage(stored) });
          applyTheme(theme.id);
          expect(Object.fromEntries(viaScript.attrs)).toEqual(Object.fromEntries(viaApply.attrs));
          if (theme.id === DEFAULT_THEME && mode !== "bogus") {
            expect(viaScript.attrs.get("data-mode")).toBe(mode);
            expect(viaScript.attrs.get("data-scheme")).toBe(mode);
          } else {
            expect(viaScript.attrs.has("data-mode")).toBe(false);
          }
          vi.unstubAllGlobals();
        }
      }
    }
  });

  test("the pinned palette is in globals.css: dark by hand, and light by hand overriding a dark system", () => {
    expect(css).toContain(':root[data-mode="dark"]:not([data-theme])');
    expect(css).toContain(':root:not([data-theme]):not([data-mode="light"])');
  });

  test("with nothing stored, an unknown id, or unreadable storage it boots the default theme", () => {
    for (const storage of [fakeStorage(), fakeStorage({ [THEME_STORAGE_KEY]: "bogus" }), fakeStorage({}, { failing: true })]) {
      const dom = boot(storage, true);
      expect(dom.attrs.has("data-theme")).toBe(false);
      expect(dom.attrs.get("data-scheme")).toBe("dark");
    }
  });

  test("it is plain JavaScript that never throws on a prototype-ish stored value", () => {
    for (const value of ["__proto__", "constructor", "toString"]) {
      const dom = boot(fakeStorage({ [THEME_STORAGE_KEY]: value }), false);
      expect(dom.attrs.has("data-theme")).toBe(false);
    }
  });
});
