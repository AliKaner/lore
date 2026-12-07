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
