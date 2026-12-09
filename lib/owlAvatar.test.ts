import { describe, expect, it } from "vitest";
import { OWL_PALETTES, owlLook } from "./owlAvatar";

describe("owlLook", () => {
  it("is the same owl for the same account", () => {
    expect(owlLook("k17abc")).toEqual(owlLook("k17abc"));
  });

  it("uses a palette from the list", () => {
    expect(OWL_PALETTES).toContain(owlLook("someone").palette);
  });

  it("gives different accounts different owls", () => {
    const looks = new Set(
      Array.from({ length: 60 }, (_, i) => {
        const look = owlLook(`user-${i}`);
        return `${OWL_PALETTES.indexOf(look.palette)}${look.tuft}${look.eyes}${look.belly}${look.extra}`;
      }),
    );
    expect(looks.size).toBeGreaterThan(40);
  });
});

import { OWL_BELLIES, OWL_EXTRAS, OWL_EYES, OWL_TUFTS } from "./owlAvatar";

describe("owlLook: invariants", () => {
  const seeds = Array.from({ length: 2000 }, (_, i) => `jd7${i.toString(36)}x${i * 7919}`);

  it("every feature is one of the allowed choices, for any seed", () => {
    for (const seed of ["", " ", "İstanbul", "ığ", "😀", "a".repeat(10_000), "\u0000", ...seeds.slice(0, 300)]) {
      const look = owlLook(seed);
      expect(OWL_PALETTES, JSON.stringify(seed.slice(0, 20))).toContain(look.palette);
      expect(OWL_TUFTS).toContain(look.tuft);
      expect(OWL_EYES).toContain(look.eyes);
      expect(OWL_BELLIES).toContain(look.belly);
      expect(OWL_EXTRAS).toContain(look.extra);
    }
  });

  it("is stable: asking again, in any order, gives the same owl", () => {
    const first = seeds.slice(0, 100).map((s) => owlLook(s));
    const again = [...seeds.slice(0, 100)].reverse().map((s) => owlLook(s)).reverse();
    expect(again).toEqual(first);
  });

  it("every choice is used by someone, and none takes a wildly unfair share", () => {
    const tally = <T extends string>(pick: (s: string) => T, options: readonly T[]) => {
      const counts = new Map<T, number>(options.map((o) => [o, 0]));
      for (const s of seeds) counts.set(pick(s), counts.get(pick(s))! + 1);
      const fair = seeds.length / options.length;
      for (const [option, n] of counts) {
        expect(n, `${option}`).toBeGreaterThan(fair * 0.6);
        expect(n, `${option}`).toBeLessThan(fair * 1.4);
      }
    };
    tally((s) => String(OWL_PALETTES.indexOf(owlLook(s).palette)), OWL_PALETTES.map((_, i) => String(i)));
    tally((s) => owlLook(s).tuft, OWL_TUFTS);
    tally((s) => owlLook(s).eyes, OWL_EYES);
    tally((s) => owlLook(s).belly, OWL_BELLIES);
    tally((s) => owlLook(s).extra, OWL_EXTRAS);
  });

  it("neighbouring ids (a1, a2, a3…) do not come out as the same owl", () => {
    const key = (s: string) => JSON.stringify(owlLook(s));
    const run = Array.from({ length: 40 }, (_, i) => key(`a${i}`));
    let same = 0;
    for (let i = 1; i < run.length; i++) if (run[i] === run[i - 1]) same++;
    expect(same).toBe(0);
  });

  it("the choices of one owl do not follow each other (palette says nothing about the tuft)", () => {
    const pairs = new Set(seeds.map((s) => `${OWL_PALETTES.indexOf(owlLook(s).palette)}-${owlLook(s).tuft}`));
    expect(pairs.size).toBe(OWL_PALETTES.length * OWL_TUFTS.length);
  });

  it("a seed and its case or accent variants are different owls' seeds", () => {
    const key = (s: string) => JSON.stringify(owlLook(s));
    const variants = new Set(["ali", "Ali", "ALI", "alı", "ali ", " ali"].map(key));
    expect(variants.size).toBeGreaterThan(3);
  });
});

describe("owl palettes", () => {
  it("are well-formed colours, and the owl differs from its own background", () => {
    for (const p of OWL_PALETTES) {
      for (const colour of Object.values(p)) expect(colour).toMatch(/^#[0-9a-f]{6}$/u);
      expect(p.body).not.toBe(p.bg);
      expect(p.eye).not.toBe(p.face);
      expect(p.dark).not.toBe(p.body);
    }
    expect(new Set(OWL_PALETTES.map((p) => p.body)).size).toBe(OWL_PALETTES.length);
  });
});
