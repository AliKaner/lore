/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { setupTest, signInAsNewUser } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");

async function setup(visibility: "public" | "private" = "public") {
  const { t, authApi } = setupTest(modules);
  const writer = await signInAsNewUser(t, authApi);
  const reader = await signInAsNewUser(t, authApi);
  const coauthor = await signInAsNewUser(t, authApi);
  const beta = await signInAsNewUser(t, authApi);
  const bookId = await writer.t.mutation(api.books.create, { title: "Kuzey", visibility });
  await t.run(async (ctx) => {
    await ctx.db.insert("bookMembers", { bookId, userId: coauthor.userId, addedAt: 1 });
    await ctx.db.insert("betaReaders", { bookId, userId: beta.userId, addedAt: 1 });
  });
  const char = (name: string, extra: { creatorId?: Id<"users">; birthYear?: string; kind?: "character" | "country" } = {}) =>
    t.run((ctx) =>
      ctx.db.insert("entities", {
        kind: extra.kind ?? "character",
        name,
        fields: extra.birthYear ? { birthYear: extra.birthYear } : {},
        custom: [],
        images: [],
        creatorId: extra.creatorId ?? writer.userId,
        createdAt: 1,
        updatedAt: 1,
      }),
    );
  const link = (from: Id<"entities">, role: string, to: Id<"entities">) =>
    t.run((ctx) => ctx.db.insert("entityLinks", { creatorId: writer.userId, fromId: from, role, toId: to }));
  const attach = (...ids: Id<"entities">[]) =>
    t.run(async (ctx) => {
      for (const entityId of ids) await ctx.db.insert("bookEntities", { bookId, entityId });
    });
  return { t, writer, reader, coauthor, beta, bookId, char, link, attach };
}
type World = Awaited<ReturnType<typeof setup>>;

const names = (people: { name: string }[]) => people.map((p) => p.name).sort();

// A grandparent line plus spouse and children around "Selin".
async function familyOf(w: World) {
  const [selin, aras, leyla, deniz, can, dede] = await Promise.all(
    ["Selin", "Aras", "Leyla", "Deniz", "Can", "Dede"].map((n) => w.char(n)),
  );
  await w.link(selin, "father", aras);
  await w.link(selin, "mother", leyla);
  await w.link(aras, "father", dede);
  await w.link(selin, "spouse", deniz);
  await w.link(can, "mother", selin);
  await w.link(can, "father", deniz);
  return { selin, aras, leyla, deniz, can, dede };
}

describe("family.tree", () => {
  test("the writer sees generations, parent edges and spouses around the asked person", async () => {
    const w = await setup();
    const f = await familyOf(w);
    const tree = await w.writer.t.query(api.family.tree, { entityId: f.selin });
    const gens = Object.fromEntries(tree!.people.map((p) => [p.name, p.gen]));
    expect(gens).toEqual({ Selin: 0, Aras: -1, Leyla: -1, Dede: -2, Deniz: 0, Can: 1 });
    expect(tree!.people.filter((p) => p.root).map((p) => p.name)).toEqual(["Selin"]);
    const edge = (p: Id<"entities">, c: Id<"entities">) => tree!.parentOf.some((e) => e.parent === p && e.child === c);
    expect(tree!.parentOf).toHaveLength(5);
    expect(edge(f.aras, f.selin) && edge(f.leyla, f.selin) && edge(f.dede, f.aras) && edge(f.selin, f.can) && edge(f.deniz, f.can)).toBe(true);
    expect(tree!.spouses).toHaveLength(1);
    expect([...tree!.spouses[0]].sort()).toEqual([f.selin, f.deniz].sort());
  });

  test("asking from another member shifts the generations around that member", async () => {
    const w = await setup();
    const f = await familyOf(w);
    const tree = await w.writer.t.query(api.family.tree, { entityId: f.aras });
    const gens = Object.fromEntries(tree!.people.map((p) => [p.name, p.gen]));
    // Aras: parent Dede above, child Selin below, grandchild Can; Deniz is Selin's spouse and Leyla her mother, so one generation above Selin.
    expect(gens).toMatchObject({ Aras: 0, Dede: -1, Selin: 1, Can: 2, Leyla: 0, Deniz: 1 });
  });

  test("a spouse link in either direction (or both) yields one spouse edge", async () => {
    const w = await setup();
    const [a, b, c] = await Promise.all(["A", "B", "C"].map((n) => w.char(n)));
    await w.link(a, "spouse", b);
    await w.link(b, "spouse", a);
    await w.link(c, "spouse", a);
    const tree = await w.writer.t.query(api.family.tree, { entityId: b });
    expect(names(tree!.people)).toEqual(["A", "B", "C"]);
    expect(tree!.spouses).toHaveLength(2);
    expect(tree!.people.every((p) => p.gen === 0)).toBe(true);
  });

  test("only three generations up and down are followed", async () => {
    const w = await setup();
    const line = await Promise.all(["g0", "g1", "g2", "g3", "g4", "g5"].map((n) => w.char(n)));
    // g1 is the father of g0, g2 of g1, …
    for (let i = 0; i < 5; i++) await w.link(line[i], "father", line[i + 1]);
    const up = await w.writer.t.query(api.family.tree, { entityId: line[0] });
    expect(names(up!.people)).toEqual(["g0", "g1", "g2", "g3"]);
    expect(Math.min(...up!.people.map((p) => p.gen))).toBe(-3);
    const down = await w.writer.t.query(api.family.tree, { entityId: line[5] });
    expect(names(down!.people)).toEqual(["g2", "g3", "g4", "g5"]);
    expect(Math.max(...down!.people.map((p) => p.gen))).toBe(3);
  });

  test("a loop in the links terminates without duplicating anyone", async () => {
    const w = await setup();
    const a = await w.char("A");
    const b = await w.char("B");
    await w.link(a, "father", b);
    await w.link(b, "father", a);
    const tree = await w.writer.t.query(api.family.tree, { entityId: a });
    expect(names(tree!.people)).toEqual(["A", "B"]);
    expect(new Set(tree!.people.map((p) => p._id)).size).toBe(2);
  });

  test("a tree never has more than 80 people", async () => {
    const w = await setup();
    const parent = await w.char("Baba");
    const kids = await w.t.run(async (ctx) => {
      const ids: Id<"entities">[] = [];
      for (let i = 0; i < 90; i++) {
        const id = await ctx.db.insert("entities", {
          kind: "character", name: `Çocuk ${i}`, fields: {}, custom: [], images: [],
          creatorId: w.writer.userId, createdAt: 1, updatedAt: 1,
        });
        await ctx.db.insert("entityLinks", { creatorId: w.writer.userId, fromId: id, role: "father", toId: parent });
        ids.push(id);
      }
      return ids;
    });
    expect(kids).toHaveLength(90);
    const tree = await w.writer.t.query(api.family.tree, { entityId: parent });
    expect(tree!.people).toHaveLength(80);
    expect(tree!.parentOf).toHaveLength(79);
  });

  test("birth year and portrait come along; a slot picture is not the portrait", async () => {
    const w = await setup();
    const a = await w.char("A", { birthYear: "300" });
    const b = await w.char("B");
    await w.link(a, "father", b);
    const stored = await w.t.run(async (ctx) => ctx.storage.store(new Blob(["x"], { type: "image/png" })));
    const slotted = await w.t.run(async (ctx) => ctx.storage.store(new Blob(["y"], { type: "image/png" })));
    await w.t.run(async (ctx) => {
      await ctx.db.patch(a, { images: [{ storageId: slotted, slot: "map" }, { storageId: stored }] });
      await ctx.db.patch(b, { images: [{ storageId: slotted, slot: "map" }] });
    });
    const tree = await w.writer.t.query(api.family.tree, { entityId: a });
    const byName = Object.fromEntries(tree!.people.map((p) => [p.name, p]));
    expect(byName.A.birthYear).toBe("300");
    expect(byName.B.birthYear).toBeNull();
    expect(byName.A.coverUrl).toBeTypeOf("string");
    expect(byName.A.coverUrl).toBe(await w.t.run((ctx) => ctx.storage.getUrl(stored)));
    expect(byName.B.coverUrl).toBeNull();
  });

  test("only the same writer's characters are followed", async () => {
    const w = await setup();
    const a = await w.char("A");
    const foreign = await w.char("Yabancı", { creatorId: w.reader.userId });
    const place = await w.char("Ülke", { kind: "country" });
    await w.link(a, "father", foreign);
    await w.link(a, "mother", place);
    const tree = await w.writer.t.query(api.family.tree, { entityId: a });
    expect(names(tree!.people)).toEqual(["A"]);
    expect(tree!.parentOf).toEqual([]);
  });

  test("a non-character root, a missing root and a stranger without a writing give null", async () => {
    const w = await setup();
    const country = await w.char("Ülke", { kind: "country" });
    const a = await w.char("A");
    expect(await w.writer.t.query(api.family.tree, { entityId: country })).toBeNull();
    await w.t.run((ctx) => ctx.db.delete(a));
    expect(await w.writer.t.query(api.family.tree, { entityId: a })).toBeNull();
  });

  test("without a writing, nobody but the character's writer sees the tree", async () => {
    const w = await setup();
    const f = await familyOf(w);
    await w.attach(...Object.values(f));
    for (const who of [w.reader, w.coauthor, w.beta, { t: w.t }]) {
      expect(await who.t.query(api.family.tree, { entityId: f.selin })).toBeNull();
    }
  });

  test("through a public writing readers and signed-out visitors see only the people who are in it", async () => {
    const w = await setup("public");
    const f = await familyOf(w);
    // Everyone except Aras (and so also Dede behind him) is in the writing.
    await w.attach(f.selin, f.leyla, f.deniz, f.can, f.dede);
    for (const who of [w.reader, { t: w.t }]) {
      const tree = await who.t.query(api.family.tree, { entityId: f.selin, bookId: w.bookId });
      expect(names(tree!.people)).toEqual(["Can", "Deniz", "Leyla", "Selin"]);
      expect(tree!.parentOf.every((e) => e.parent !== f.aras && e.child !== f.aras)).toBe(true);
    }
  });

  test("the root itself must be in that writing", async () => {
    const w = await setup("public");
    const f = await familyOf(w);
    await w.attach(f.aras);
    expect(await w.reader.t.query(api.family.tree, { entityId: f.selin, bookId: w.bookId })).toBeNull();
  });

  test("a private writing shows its family tree to co-authors and beta readers only", async () => {
    const w = await setup("private");
    const f = await familyOf(w);
    await w.attach(...Object.values(f));
    for (const who of [w.coauthor, w.beta]) {
      const tree = await who.t.query(api.family.tree, { entityId: f.selin, bookId: w.bookId });
      expect(tree!.people).toHaveLength(6);
    }
    expect(await w.reader.t.query(api.family.tree, { entityId: f.selin, bookId: w.bookId })).toBeNull();
    expect(await w.t.query(api.family.tree, { entityId: f.selin, bookId: w.bookId })).toBeNull();
  });

  test("a trashed writing shows nothing to readers", async () => {
    const w = await setup("public");
    const f = await familyOf(w);
    await w.attach(...Object.values(f));
    await w.t.run((ctx) => ctx.db.patch(w.bookId, { trashedAt: Date.now() }));
    expect(await w.reader.t.query(api.family.tree, { entityId: f.selin, bookId: w.bookId })).toBeNull();
    expect(await w.coauthor.t.query(api.family.tree, { entityId: f.selin, bookId: w.bookId })).toBeNull();
  });

  test("the writer sees everyone even when passing a writing they are not in", async () => {
    const w = await setup("public");
    const f = await familyOf(w);
    const tree = await w.writer.t.query(api.family.tree, { entityId: f.selin, bookId: w.bookId });
    expect(tree!.people).toHaveLength(6);
  });
});

describe("family.web", () => {
  async function cast(w: World) {
    const [a, b, c, d, loner] = await Promise.all(["A", "B", "C", "D", "Yalnız"].map((n) => w.char(n)));
    await w.link(a, "friends", b);
    await w.link(c, "enemies", a);
    await w.link(b, "loves", d);
    return { a, b, c, d, loner };
  }

  test("around one character: its neighbours both ways, and the links among them", async () => {
    const w = await setup();
    const { a, b, c, d } = await cast(w);
    const web = await w.writer.t.query(api.family.web, { entityId: a });
    expect(names(web!.nodes)).toEqual(["A", "B", "C"]);
    expect(web!.nodes.filter((n) => n.root).map((n) => n._id)).toEqual([a]);
    const edges = web!.edges.map((e) => `${e.from}:${e.role}:${e.to}`).sort();
    expect(edges).toEqual([`${a}:friends:${b}`, `${c}:enemies:${a}`].sort());
    // D is two steps away: out of the picture, and so is B's link to D.
    expect(web!.nodes.some((n) => n._id === d)).toBe(false);
  });

  test("links among neighbours are drawn too", async () => {
    const w = await setup();
    const { a, b, c } = await cast(w);
    await w.link(b, "rivals", c);
    const web = await w.writer.t.query(api.family.web, { entityId: a });
    expect(web!.edges.map((e) => e.role).sort()).toEqual(["enemies", "friends", "rivals"]);
    expect(web!.edges.some((e) => e.from === b && e.to === c)).toBe(true);
  });

  test("a character with no links still appears as the root, alone", async () => {
    const w = await setup();
    const { loner } = await cast(w);
    const web = await w.writer.t.query(api.family.web, { entityId: loner });
    expect(web!.nodes.map((n) => [n.name, n.root])).toEqual([["Yalnız", true]]);
    expect(web!.edges).toEqual([]);
  });

  test("family roles are part of the web and a link to oneself is ignored", async () => {
    const w = await setup();
    const a = await w.char("A");
    const b = await w.char("B");
    await w.link(a, "father", b);
    await w.link(a, "mentors", a);
    const web = await w.writer.t.query(api.family.web, { entityId: a });
    expect(web!.edges).toEqual([{ from: a, to: b, role: "father" }]);
  });

  test("without an entity, the writer's whole cast; characters with no links are left out", async () => {
    const w = await setup();
    const { loner } = await cast(w);
    await w.char("Başkasının", { creatorId: w.reader.userId });
    const web = await w.writer.t.query(api.family.web, {});
    expect(names(web!.nodes)).toEqual(["A", "B", "C", "D"]);
    expect(web!.nodes.some((n) => n._id === loner)).toBe(false);
    expect(web!.nodes.every((n) => n.root === false)).toBe(true);
    expect(web!.edges).toHaveLength(3);
    // Another writer's cast is theirs alone.
    const theirs = await w.reader.t.query(api.family.web, {});
    expect(theirs).toEqual({ nodes: [], edges: [] });
  });

  test("signed-out callers get nothing without an entity, and null for a non-character or missing one", async () => {
    const w = await setup();
    const country = await w.char("Ülke", { kind: "country" });
    const { a } = await cast(w);
    expect(await w.t.query(api.family.web, {})).toBeNull();
    expect(await w.writer.t.query(api.family.web, { entityId: country })).toBeNull();
    await w.t.run((ctx) => ctx.db.delete(a));
    expect(await w.writer.t.query(api.family.web, { entityId: a })).toBeNull();
  });

  test("other writers' characters never enter the writer's web", async () => {
    const w = await setup();
    const a = await w.char("A");
    const foreign = await w.char("Yabancı", { creatorId: w.reader.userId });
    await w.link(a, "friends", foreign);
    const web = await w.writer.t.query(api.family.web, { entityId: a });
    expect(web!.nodes.map((n) => n.name)).toEqual(["A"]);
    expect(web!.edges).toEqual([]);
  });

  test("a reader needs a visible writing that contains the character, and sees only its people", async () => {
    const w = await setup("public");
    const { a, b, c } = await cast(w);
    // Without a writing, or with one that doesn't hold A: nothing.
    expect(await w.reader.t.query(api.family.web, { entityId: a })).toBeNull();
    expect(await w.reader.t.query(api.family.web, { entityId: a, bookId: w.bookId })).toBeNull();
    await w.attach(a, b);
    for (const who of [w.reader, { t: w.t }]) {
      const web = await who.t.query(api.family.web, { entityId: a, bookId: w.bookId });
      expect(names(web!.nodes)).toEqual(["A", "B"]);
      expect(web!.edges).toEqual([{ from: a, to: b, role: "friends" }]);
      expect(web!.nodes.some((n) => n._id === c)).toBe(false);
    }
  });

  test("a private or trashed writing hides the web from outsiders", async () => {
    const w = await setup("private");
    const { a, b } = await cast(w);
    await w.attach(a, b);
    expect(await w.reader.t.query(api.family.web, { entityId: a, bookId: w.bookId })).toBeNull();
    expect(await w.t.query(api.family.web, { entityId: a, bookId: w.bookId })).toBeNull();
    for (const who of [w.coauthor, w.beta]) {
      expect(names((await who.t.query(api.family.web, { entityId: a, bookId: w.bookId }))!.nodes)).toEqual(["A", "B"]);
    }
    await w.t.run((ctx) => ctx.db.patch(w.bookId, { trashedAt: Date.now() }));
    expect(await w.coauthor.t.query(api.family.web, { entityId: a, bookId: w.bookId })).toBeNull();
  });
});
