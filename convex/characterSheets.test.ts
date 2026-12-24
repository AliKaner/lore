/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import {
  COC_SKILLS,
  DND_SKILLS,
  PF_SKILLS,
  SHEET_BLOCKS,
  SHEET_SYSTEMS,
  cocDamage,
  cocMove,
  dndModifier,
  dndProficiency,
  isSheetKey,
  pfProficiency,
  rowBonus,
  sheetFields,
  sheetSummary,
  sheetValueError,
  type SheetRow,
} from "./characterSheets";
import { valueKeysOf } from "./entityKinds";

const modules = import.meta.glob("./**/*.ts");

const summaryOf = (system: Parameters<typeof sheetSummary>[0], values: Record<string, string>) =>
  Object.fromEntries(sheetSummary(system, values).map((item) => [item.label, item.value]));

describe("sheet catalog", () => {
  test("every system has fields, keys carry the system's prefix, and keys are unique within a system", () => {
    const prefix = { dnd2014: "dnd.", dnd2024: "dnd.", pf2e: "pf.", coc7: "coc.", wod: "wod." } as const;
    for (const system of SHEET_SYSTEMS) {
      const keys = sheetFields(system.id).map((field) => field.key);
      expect(keys.length, system.id).toBeGreaterThan(20);
      expect(new Set(keys).size, system.id).toBe(keys.length);
      for (const key of keys) expect(key.startsWith(prefix[system.id]), key).toBe(true);
    }
  });

  test("the D&D editions share their numbers but keep their own parts", () => {
    const of = (id: "dnd2014" | "dnd2024") => new Set(sheetFields(id).map((field) => field.key));
    const old = of("dnd2014");
    const now = of("dnd2024");
    for (const key of ["dnd.str", "dnd.level", "dnd.skill.stealth", "dnd.save.dex", "dnd.ac"]) {
      expect(old.has(key) && now.has(key), key).toBe(true);
    }
    expect(old.has("dnd.race") && old.has("dnd.flaws") && !old.has("dnd.species")).toBe(true);
    expect(now.has("dnd.species") && now.has("dnd.originFeat") && now.has("dnd.masteries") && !now.has("dnd.race")).toBe(true);
  });

  test("the full skill lists are there", () => {
    expect(DND_SKILLS).toHaveLength(18);
    expect(PF_SKILLS).toHaveLength(16);
    expect(COC_SKILLS.length).toBeGreaterThanOrEqual(40);
    const wod = SHEET_BLOCKS.wod.find((block) => block.type === "dots" && block.title === "Yetenekler");
    expect(wod?.type === "dots" && wod.groups.map((group) => group.fields.length)).toEqual([10, 10, 10]);
  });

  test("a character accepts every sheet key; other kinds don't", () => {
    const character = valueKeysOf("character");
    for (const system of SHEET_SYSTEMS) for (const field of sheetFields(system.id)) expect(character.has(field.key), field.key).toBe(true);
    expect(character.has("sheet")).toBe(true);
    expect(valueKeysOf("place").has("dnd.str")).toBe(false);
    expect(isSheetKey("dnd.attacks") && isSheetKey("sheet") && !isSheetKey("history")).toBe(true);
  });
});

describe("sheet values", () => {
  test("numbers, dots, ticks and choices are checked", () => {
    expect(sheetValueError("sheet", "dnd2024")).toBeNull();
    expect(sheetValueError("sheet", "gurps")).not.toBeNull();
    expect(sheetValueError("dnd.str", "18")).toBeNull();
    expect(sheetValueError("dnd.str", "31")).not.toBeNull();
    expect(sheetValueError("dnd.str", "0")).not.toBeNull();
    expect(sheetValueError("dnd.str", "1.5")).not.toBeNull();
    expect(sheetValueError("dnd.level", "abc")).not.toBeNull();
    expect(sheetValueError("pf.str", "-1")).toBeNull();
    expect(sheetValueError("wod.humanity", "10")).toBeNull();
    expect(sheetValueError("wod.strength", "6")).not.toBeNull();
    expect(sheetValueError("dnd.save.str", "1")).toBeNull();
    expect(sheetValueError("dnd.save.str", "yes")).not.toBeNull();
    expect(sheetValueError("dnd.skill.stealth", "2")).toBeNull();
    expect(sheetValueError("dnd.skill.stealth", "3")).not.toBeNull();
    expect(sheetValueError("pf.skill.stealth", "4")).toBeNull();
    expect(sheetValueError("pf.skill.stealth", "3")).not.toBeNull();
    expect(sheetValueError("dnd.attacks", "Uzun yay")).toBeNull();
  });
});

describe("worked-out numbers", () => {
  test("D&D modifiers and proficiency by level", () => {
    expect([1, 8, 9, 10, 11, 18, 20, 30].map(dndModifier)).toEqual([-5, -1, -1, 0, 0, 4, 5, 10]);
    expect([1, 4, 5, 8, 9, 12, 13, 16, 17, 20].map(dndProficiency)).toEqual([2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
  });

  test("a D&D skill adds proficiency once, expertise twice; a save adds it when ticked", () => {
    const values = { "dnd.level": "5", "dnd.dex": "18", "dnd.wis": "14", "dnd.skill.stealth": "2", "dnd.skill.perception": "1", "dnd.save.dex": "1" };
    const skill = (id: string, ability: string): SheetRow => ({ field: { key: `dnd.skill.${id}`, label: id, type: "select", options: [] }, ability });
    expect(rowBonus("dnd2024", skill("stealth", "dex"), values)).toBe(4 + 6);
    expect(rowBonus("dnd2024", skill("perception", "wis"), values)).toBe(2 + 3);
    expect(rowBonus("dnd2024", skill("acrobatics", "dex"), values)).toBe(4);
    expect(rowBonus("dnd2014", { field: { key: "dnd.save.dex", label: "", type: "check" }, ability: "dex" }, values)).toBe(7);
    expect(rowBonus("dnd2014", { field: { key: "dnd.save.str", label: "", type: "check" }, ability: "str" }, values)).toBe(0);
    const summary = summaryOf("dnd2024", { ...values, "dnd.initBonus": "3", "dnd.spellAbility": "wis" });
    expect(summary).toMatchObject({ "Yetkinlik bonusu": "+3", "İnisiyatif": "+7", "Pasif algı": "15", "Büyü kurtarma ZD": "13", "Büyü saldırısı": "+5" });
  });

  test("Pathfinder: rank plus level when trained, nothing when untrained", () => {
    expect(pfProficiency(0, 5)).toBe(0);
    expect(pfProficiency(2, 5)).toBe(7);
    expect(pfProficiency(8, 20)).toBe(28);
    const values = { "pf.level": "5", "pf.dex": "4", "pf.wis": "3", "pf.perception": "4", "pf.classDcAbility": "dex", "pf.classDc": "2" };
    expect(rowBonus("pf2e", { field: { key: "pf.skill.stealth", label: "", type: "select", options: [] }, ability: "dex" }, { ...values, "pf.skill.stealth": "4" })).toBe(13);
    expect(summaryOf("pf2e", values)).toEqual({ "Algı": "+12", "Sınıf ZD": "21" });
  });

  test("Call of Cthulhu: damage bonus, build, move and the derived maxima", () => {
    expect(cocDamage(40, 20)).toEqual({ bonus: "-2", build: -2 });
    expect(cocDamage(50, 30)).toEqual({ bonus: "-1", build: -1 });
    expect(cocDamage(60, 60)).toEqual({ bonus: "0", build: 0 });
    expect(cocDamage(80, 70)).toEqual({ bonus: "+1D4", build: 1 });
    expect(cocDamage(90, 90)).toEqual({ bonus: "+1D6", build: 2 });
    expect(cocDamage(120, 100)).toEqual({ bonus: "+2D6", build: 3 });
    expect(cocMove(40, 40, 60)).toBe(7);
    expect(cocMove(70, 70, 60)).toBe(9);
    expect(cocMove(70, 40, 60)).toBe(8);
    const summary = summaryOf("coc7", { "coc.str": "50", "coc.con": "60", "coc.siz": "55", "coc.dex": "70", "coc.pow": "58", "coc.skill.cthulhuMythos": "4" });
    expect(summary).toMatchObject({ "En yüksek can": "11", "Başlangıç akıl sağlığı": "58", "En yüksek akıl sağlığı": "95", "En yüksek büyü puanı": "11", "Hasar bonusu": "0", "Hareket": "8", "Kaçınma tabanı": "35" });
  });

  test("a figure whose inputs are empty reads a dash, not a made-up number", () => {
    expect(summaryOf("coc7", {})).toMatchObject({ "En yüksek can": "—", "Hasar bonusu": "—", "Hareket": "—", "En yüksek akıl sağlığı": "99" });
    expect(summaryOf("dnd2024", {})).toMatchObject({ "Yetkinlik bonusu": "+2", "İnisiyatif": "—", "Pasif algı": "—" });
    expect(summaryOf("pf2e", {})).toEqual({ "Algı": "—" });
    expect(summaryOf("wod", {})["Kan havuzu üst sınırı"]).toBe("—");
  });

  test("World of Darkness: blood pool by generation and willpower left", () => {
    expect(summaryOf("wod", { "wod.generation": "13", "wod.willpower": "6", "wod.willpowerSpent": "2" })).toEqual({ "Kan havuzu üst sınırı": "10", "Kalan irade": "4" });
    expect(summaryOf("wod", { "wod.generation": "8" })["Kan havuzu üst sınırı"]).toBe("15");
  });
});

describe("saving a sheet", () => {
  test("a character keeps its sheet and values; wrong values are refused; switching keeps everything", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asOwner } = await signInAsNewUser(t, authApi);
    const id = await asOwner.mutation(api.entities.create, { kind: "character", name: "Selin" });
    await asOwner.mutation(api.entities.update, {
      entityId: id,
      fields: { sheet: "dnd2024", "dnd.level": "5", "dnd.dex": "18", "dnd.skill.stealth": "2", "dnd.save.dex": "1", "dnd.attacks": "Uzun yay: +7" },
    });
    await expect(asOwner.mutation(api.entities.update, { entityId: id, fields: { "dnd.dex": "40" } })).rejects.toThrow();
    await expect(asOwner.mutation(api.entities.update, { entityId: id, fields: { sheet: "gurps" } })).rejects.toThrow();
    await expect(asOwner.mutation(api.entities.update, { entityId: id, fields: { "dnd.skill.stealth": "5" } })).rejects.toThrow();
    await asOwner.mutation(api.entities.update, { entityId: id, fields: { sheet: "coc7", "coc.pow": "58" } });
    const selin = await asOwner.query(api.entities.get, { entityId: id });
    expect(selin?.fields).toMatchObject({ sheet: "coc7", "dnd.dex": "18", "dnd.skill.stealth": "2", "coc.pow": "58" });

    // Back to a story character: the field goes, the numbers stay.
    await asOwner.mutation(api.entities.update, { entityId: id, fields: { sheet: "" } });
    const again = await asOwner.query(api.entities.get, { entityId: id });
    expect(again?.fields.sheet).toBeUndefined();
    expect(again?.fields["dnd.dex"]).toBe("18");
  });

  test("a character made in a project can start with a sheet; other records can't", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asOwner } = await signInAsNewUser(t, authApi);
    const bookId = await asOwner.mutation(api.books.create, { title: "Kampanya", kind: "project", visibility: "private" });
    const itemId = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Tarn", record: "character", sheet: "pf2e" });
    const doc = await asOwner.query(api.projects.get, { itemId });
    const tarn = await asOwner.query(api.entities.get, { entityId: doc!.entityId! });
    expect(tarn?.fields).toEqual({ sheet: "pf2e" });
    await expect(asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Liman", record: "place", sheet: "pf2e" })).rejects.toThrow();
    await expect(asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Not", sheet: "pf2e" })).rejects.toThrow();
    await expect(asOwner.mutation(api.entities.create, { kind: "creature", name: "Ejder", sheet: "dnd2024" })).rejects.toThrow();
    const plain = await asOwner.mutation(api.entities.create, { kind: "character", name: "Ada", sheet: "wod" });
    expect((await asOwner.query(api.entities.get, { entityId: plain }))?.fields).toEqual({ sheet: "wod" });
  });

  test("a place can't carry a sheet", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asOwner } = await signInAsNewUser(t, authApi);
    const id = await asOwner.mutation(api.entities.create, { kind: "place", name: "Liman" });
    await expect(asOwner.mutation(api.entities.update, { entityId: id, fields: { sheet: "dnd2024" } })).rejects.toThrow();
  });
});
