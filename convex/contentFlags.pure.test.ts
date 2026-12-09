import { describe, expect, test } from "vitest";
import { contentFlagsArgs, normalizeFlags } from "./contentFlags";

describe("normalizeFlags", () => {
  test.each([
    [{}, { adult: false, smut: false }],
    [{ adult: undefined, smut: undefined }, { adult: false, smut: false }],
    [{ adult: true }, { adult: true, smut: false }],
    [{ adult: false }, { adult: false, smut: false }],
    [{ smut: true }, { adult: true, smut: true }],
    [{ smut: true, adult: false }, { adult: true, smut: true }],
    [{ smut: true, adult: true }, { adult: true, smut: true }],
    [{ smut: false, adult: true }, { adult: true, smut: false }],
    [{ smut: false, adult: false }, { adult: false, smut: false }],
  ])("%j -> %j", (input, out) => {
    expect(normalizeFlags(input)).toEqual(out);
  });

  test("smut always implies adult, for every combination", () => {
    for (const adult of [undefined, true, false]) {
      for (const smut of [undefined, true, false]) {
        const r = normalizeFlags({ adult, smut });
        if (r.smut) expect(r.adult).toBe(true);
        expect(typeof r.adult).toBe("boolean");
        expect(typeof r.smut).toBe("boolean");
      }
    }
  });

  test("is idempotent and does not mutate its input", () => {
    const input = { smut: true };
    const once = normalizeFlags(input);
    expect(input).toEqual({ smut: true });
    expect(normalizeFlags(once)).toEqual(once);
  });

  test("argument validators are both optional booleans", () => {
    expect(Object.keys(contentFlagsArgs).sort()).toEqual(["adult", "smut"]);
    for (const validator of Object.values(contentFlagsArgs)) expect(validator.isOptional).toBe("optional");
  });
});
