import { describe, expect, test } from "vitest";
import {
  ENTITY_KINDS,
  ENTITY_KIND_ORDER,
  LIMITS,
  entityKindValidator,
  fieldsOf,
  imageField,
  kindFromSlug,
  linkField,
  markStyleOf,
  valueKeysOf,
  type EntityKind,
} from "./entityKinds";

function literalsOf(validator: { kind: string; value?: unknown; members?: unknown[] }): string[] {
  if (validator.kind === "literal") return [String(validator.value)];
  expect(validator.kind).toBe("union");
  return (validator.members as (typeof validator)[]).flatMap(literalsOf);
}

describe("entity kind tables", () => {
  test("validator, config table and display order name exactly the same kinds, once each", () => {
    const declared = literalsOf(entityKindValidator);
    expect(new Set(declared).size).toBe(declared.length);
    expect([...declared].sort()).toEqual(Object.keys(ENTITY_KINDS).sort());
    expect([...ENTITY_KIND_ORDER].sort()).toEqual([...declared].sort());
    expect(new Set(ENTITY_KIND_ORDER).size).toBe(ENTITY_KIND_ORDER.length);
  });

  test("slugs are unique and round-trip through kindFromSlug", () => {
    const slugs = ENTITY_KIND_ORDER.map((k) => ENTITY_KINDS[k].slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const kind of ENTITY_KIND_ORDER) expect(kindFromSlug(ENTITY_KINDS[kind].slug)).toBe(kind);
  });

  test("old Turkish slugs still resolve; nothing else does", () => {
    expect(kindFromSlug("karakter")).toBe("character");
    expect(kindFromSlug("mekan")).toBe("place");
    expect(kindFromSlug("esya")).toBe("item");
    expect(kindFromSlug("silah")).toBe("weapon");
    for (const bad of [null, undefined, "", "Character", "nope", " character"]) expect(kindFromSlug(bad)).toBeNull();
  });

  test("object prototype names are not slugs", () => {
    for (const bad of ["constructor", "toString", "hasOwnProperty", "__proto__", "valueOf"]) {
      expect(kindFromSlug(bad)).toBeNull();
    }
  });

  test("every kind has labels, a glyph and at least one field", () => {
    for (const kind of ENTITY_KIND_ORDER) {
      const c = ENTITY_KINDS[kind];
      for (const s of [c.label, c.plural, c.glyph, c.namePlaceholder, c.summaryPlaceholder]) expect(s.trim()).not.toBe("");
      expect(fieldsOf(kind).length).toBeGreaterThan(0);
      for (const section of c.sections) {
        expect(section.title.trim()).not.toBe("");
        expect(section.fields.length).toBeGreaterThan(0);
      }
    }
  });

  test("field keys are unique within a kind and never collide with the lifespan's stored keys", () => {
    for (const kind of ENTITY_KIND_ORDER) {
      const keys = fieldsOf(kind).map((f) => f.key);
      expect(new Set(keys).size, kind).toBe(keys.length);
      if (keys.includes("lifespan")) {
        expect(keys).not.toContain("age");
        expect(keys).not.toContain("birthYear");
      }
    }
  });

  test("link fields point at real kinds and read back from the other side", () => {
    for (const kind of ENTITY_KIND_ORDER) {
      for (const field of fieldsOf(kind)) {
        if (field.type !== "link") continue;
        expect(field.kinds.length, `${kind}.${field.key}`).toBeGreaterThan(0);
        expect(new Set(field.kinds).size).toBe(field.kinds.length);
        for (const target of field.kinds) expect(ENTITY_KIND_ORDER).toContain(target);
        expect(field.reverse.trim()).not.toBe("");
      }
    }
  });

  test("linkField / imageField find only their own field type", () => {
    expect(linkField("character", "father")?.kinds).toEqual(["character"]);
    expect(linkField("character", "gender")).toBeNull();
    expect(linkField("character", "missing")).toBeNull();
    expect(imageField("character", "father")).toBeNull();
    let images = 0;
    for (const kind of ENTITY_KIND_ORDER) {
      for (const f of fieldsOf(kind)) {
        if (f.type === "image") {
          images++;
          expect(imageField(kind, f.key)).toBe(f);
          expect(linkField(kind, f.key)).toBeNull();
        }
      }
    }
    expect(images).toBeGreaterThan(0);
  });

  test("valueKeysOf holds exactly text, longtext and the lifespan pair, never links or images", () => {
    for (const kind of ENTITY_KIND_ORDER) {
      const keys = valueKeysOf(kind);
      for (const f of fieldsOf(kind)) {
        if (f.type === "text" || f.type === "longtext") expect(keys.get(f.key)).toBe(f.type);
        if (f.type === "link" || f.type === "image") expect(keys.has(f.key)).toBe(false);
        if (f.type === "lifespan") {
          expect(keys.get("age")).toBe("text");
          expect(keys.get("birthYear")).toBe("text");
          expect(keys.has("lifespan")).toBe(false);
        }
      }
    }
    expect(valueKeysOf("character").has("age")).toBe(true);
    expect(valueKeysOf("place").has("age")).toBe(false);
  });

  test("markStyleOf is total and groups kinds as documented", () => {
    const expected: Record<EntityKind, "character" | "place" | "thing"> = {
      character: "character",
      creature: "character",
      place: "place",
      country: "place",
      building: "place",
      race: "thing",
      group: "thing",
      weapon: "thing",
      item: "thing",
      quest: "thing",
    };
    for (const kind of ENTITY_KIND_ORDER) expect(markStyleOf(kind), kind).toBe(expected[kind]);
  });

  test("limits are positive integers ordered sensibly", () => {
    for (const n of Object.values(LIMITS)) expect(Number.isInteger(n) && n > 0).toBe(true);
    expect(LIMITS.name).toBeLessThanOrEqual(LIMITS.summary);
    expect(LIMITS.text).toBeLessThan(LIMITS.longtext);
  });
});
