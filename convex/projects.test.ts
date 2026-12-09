/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";
import { ENTITY_KIND_ORDER } from "./entityKinds";

const modules = import.meta.glob("./**/*.ts");

const text = (words: string) => JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });
const linkTo = (id: string, label: string) =>
  JSON.stringify({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: label, marks: [{ type: "link", attrs: { href: `#doc-${id}` } }] }] }],
  });

async function setup() {
  const { t, authApi } = setupTest(modules);
  const { t: asOwner } = await signInAsNewUser(t, authApi);
  const bookId = await asOwner.mutation(api.books.create, { title: "Proje", kind: "project", visibility: "private" });
  return { t, authApi, asOwner, bookId };
}

describe("projects", () => {
  test("folders hold documents, in the order they were added", async () => {
    const { asOwner, bookId } = await setup();
    const folder = await asOwner.mutation(api.projects.create, { bookId, type: "folder", title: "Karakterler" });
    const a = await asOwner.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "Ada" });
    const b = await asOwner.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "Bora" });
    const tree = await asOwner.query(api.projects.tree, { bookId });
    expect(tree?.map((i) => [i.title, i.parentId])).toEqual([
      ["Karakterler", null],
      ["Ada", folder],
      ["Bora", folder],
    ]);
    expect(a).not.toBe(b);
  });

  test("a document can't be a parent, and only the owner edits", async () => {
    const { t, authApi, asOwner, bookId } = await setup();
    const doc = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Not" });
    await expect(asOwner.mutation(api.projects.create, { bookId, parentId: doc, type: "doc", title: "x" })).rejects.toThrow();
    const { t: asStranger } = await signInAsNewUser(t, authApi);
    await expect(asStranger.mutation(api.projects.create, { bookId, type: "doc", title: "x" })).rejects.toThrow();
  });

  test("saving counts words, and the desk numbers follow", async () => {
    const { t, asOwner, bookId } = await setup();
    const doc = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Not" });
    await asOwner.mutation(api.projects.saveContent, { itemId: doc, content: text("bir iki üç dört") });
    const book = await t.run((ctx) => ctx.db.get(bookId));
    expect(book?.wordCount).toBe(4);
    expect(book?.chapterCount).toBe(1);
  });

  test("links between documents show up on both ends, and go when the text drops them", async () => {
    const { asOwner, bookId } = await setup();
    const a = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Ada" });
    const b = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Bora" });
    await asOwner.mutation(api.projects.saveContent, { itemId: a, content: linkTo(b, "Bora") });
    expect((await asOwner.query(api.projects.get, { itemId: a }))?.links.map((l) => l.title)).toEqual(["Bora"]);
    expect((await asOwner.query(api.projects.get, { itemId: b }))?.backlinks.map((l) => l.title)).toEqual(["Ada"]);
    await asOwner.mutation(api.projects.saveContent, { itemId: a, content: text("artık bağ yok") });
    expect((await asOwner.query(api.projects.get, { itemId: b }))?.backlinks).toEqual([]);
  });

  test("moving puts an item before another, into a folder, never into itself", async () => {
    const { asOwner, bookId } = await setup();
    const folder = await asOwner.mutation(api.projects.create, { bookId, type: "folder", title: "K" });
    const inner = await asOwner.mutation(api.projects.create, { bookId, parentId: folder, type: "folder", title: "İç" });
    const a = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "A" });
    const b = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "B" });
    await asOwner.mutation(api.projects.move, { itemId: b, parentId: null, beforeId: a });
    const top = (await asOwner.query(api.projects.tree, { bookId }))!.filter((i) => i.parentId === null).map((i) => i.title);
    expect(top).toEqual(["K", "B", "A"]);
    await asOwner.mutation(api.projects.move, { itemId: a, parentId: inner });
    expect((await asOwner.query(api.projects.tree, { bookId }))!.find((i) => i._id === a)?.parentId).toBe(inner);
    await expect(asOwner.mutation(api.projects.move, { itemId: folder, parentId: inner })).rejects.toThrow();
  });

  test("deleting a folder takes what is inside it, and the links to it", async () => {
    const { asOwner, bookId } = await setup();
    const folder = await asOwner.mutation(api.projects.create, { bookId, type: "folder", title: "K" });
    const inner = await asOwner.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "İç" });
    const outer = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Dış" });
    await asOwner.mutation(api.projects.saveContent, { itemId: outer, content: linkTo(inner, "İç") });
    expect(await asOwner.mutation(api.projects.remove, { itemId: folder })).toBe(2);
    expect((await asOwner.query(api.projects.tree, { bookId }))!.map((i) => i.title)).toEqual(["Dış"]);
    expect((await asOwner.query(api.projects.get, { itemId: outer }))?.links).toEqual([]);
  });

  test("folders and documents can be coloured, given an icon and a kind", async () => {
    const { t, asOwner, bookId } = await setup();
    const folder = await asOwner.mutation(api.projects.create, { bookId, type: "folder", title: "Karakterler", color: "rose", icon: "user", preset: "character" });
    const doc = await asOwner.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "Ada", content: text("bir iki üç") });
    let row = (await asOwner.query(api.projects.tree, { bookId }))!.find((i) => i._id === folder);
    expect([row?.color, row?.icon, row?.preset]).toEqual(["rose", "user", "character"]);
    // A starting text counts as words.
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.wordCount).toBe(3);

    await asOwner.mutation(api.projects.style, { itemId: folder, color: "sky", icon: null });
    row = (await asOwner.query(api.projects.tree, { bookId }))!.find((i) => i._id === folder);
    expect([row?.color, row?.icon, row?.preset]).toEqual(["sky", null, "character"]);
    await asOwner.mutation(api.projects.style, { itemId: doc, icon: "feather" });
    expect((await asOwner.query(api.projects.get, { itemId: doc }))?.icon).toBe("feather");

    await expect(asOwner.mutation(api.projects.style, { itemId: folder, color: "pembe" })).rejects.toThrow();
    await expect(asOwner.mutation(api.projects.style, { itemId: folder, icon: "nope" })).rejects.toThrow();
    await expect(asOwner.mutation(api.projects.style, { itemId: folder, preset: "nope" })).rejects.toThrow();
    // Only a folder has a kind.
    await expect(asOwner.mutation(api.projects.style, { itemId: doc, preset: "place" })).rejects.toThrow();
  });

  test("writing in a document counts toward the day's words, once", async () => {
    const { t, asOwner, bookId } = await setup();
    const doc = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Not" });
    await asOwner.mutation(api.projects.saveContent, { itemId: doc, content: text("bir iki üç dört") });
    await asOwner.mutation(api.projects.saveContent, { itemId: doc, content: text("bir iki üç dört beş altı") });
    const rows = await t.run((ctx) => ctx.db.query("dailyActivity").collect());
    expect(rows.reduce((sum, row) => sum + row.wordsWritten, 0)).toBe(6);
  });

  test("the project's links come back for its map, and only to who may see it", async () => {
    const { t, authApi, asOwner, bookId } = await setup();
    const a = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Ada" });
    const b = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Bora" });
    await asOwner.mutation(api.projects.saveContent, { itemId: a, content: linkTo(b, "Bora") });
    expect(await asOwner.query(api.projects.links, { bookId })).toEqual([{ from: a, to: b }]);
    const { t: asStranger } = await signInAsNewUser(t, authApi);
    expect(await asStranger.query(api.projects.links, { bookId })).toBeNull();
  });

  test("only a project has an inside", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asOwner } = await signInAsNewUser(t, authApi);
    const book = await asOwner.mutation(api.books.create, { title: "Kitap", visibility: "private" });
    await expect(asOwner.mutation(api.projects.create, { bookId: book, type: "doc", title: "x" })).rejects.toThrow();
  });
});

describe("project documents that are records", () => {
  test("a character preset makes a real character, part of the book and its world", async () => {
    const { t, asOwner, bookId } = await setup();
    const folder = await asOwner.mutation(api.projects.create, { bookId, type: "folder", title: "Karakterler", preset: "character" });
    const item = await asOwner.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "  Selin   Aras ", record: "character" });

    const row = (await asOwner.query(api.projects.tree, { bookId }))!.find((i) => i._id === item);
    expect([row?.title, row?.record, row?.type, row?.words]).toEqual(["Selin Aras", "character", "doc", 0]);

    const named = await asOwner.query(api.entities.listForBook, { bookId });
    expect(named.map((e) => [e.kind, e.name])).toEqual([["character", "Selin Aras"]]);
    const doc = await asOwner.query(api.projects.get, { itemId: item });
    expect(doc).toMatchObject({ record: "character", entityId: named[0]._id, recordEditable: true, event: null, canWrite: true });
    expect((await t.run((ctx) => ctx.db.query("worldEntities").collect())).map((link) => link.entityId)).toEqual([named[0]._id]);
    // It counts as a document of the project.
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.chapterCount).toBe(1);

    // The form is the entity's own; the page holds no text.
    await asOwner.mutation(api.entities.update, { entityId: named[0]._id, fields: { role: "Harita ustası" } });
    await expect(asOwner.mutation(api.projects.saveContent, { itemId: item, content: text("bir iki") })).rejects.toThrow();
  });

  test("every kind of the world can be a document, and so can an event", async () => {
    const { asOwner, bookId } = await setup();
    for (const kind of ENTITY_KIND_ORDER) {
      await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: `Bir ${kind}`, record: kind });
    }
    const named = await asOwner.query(api.entities.listForBook, { bookId });
    expect(named.map((e) => e.kind).sort()).toEqual([...ENTITY_KIND_ORDER].sort());
    expect(named).toHaveLength(new Set(named.map((e) => e._id)).size);
  });

  test("an event preset makes an event of the book's timeline", async () => {
    const { asOwner, bookId } = await setup();
    const item = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Kuzey Limanı yandı", record: "event" });
    const doc = await asOwner.query(api.projects.get, { itemId: item });
    expect(doc).toMatchObject({ record: "event", entityId: null, recordEditable: true, event: { title: "Kuzey Limanı yandı", year: null } });
    const events = await asOwner.query(api.events.list, { bookId });
    expect(events.map((e) => [e.title, e.bookId])).toEqual([["Kuzey Limanı yandı", bookId]]);

    await asOwner.mutation(api.events.update, { eventId: doc!.event!._id, year: 318, dateLabel: "İlkbahar", description: "Liman gece yandı." });
    expect((await asOwner.query(api.projects.get, { itemId: item }))?.event).toMatchObject({ year: 318, dateLabel: "İlkbahar", description: "Liman gece yandı." });
  });

  test("renaming the document, the entity or the event renames the others", async () => {
    const { asOwner, bookId } = await setup();
    const person = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Selin", record: "character" });
    const battle = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Savaş", record: "event" });
    const entityId = (await asOwner.query(api.projects.get, { itemId: person }))!.entityId!;
    const eventId = (await asOwner.query(api.projects.get, { itemId: battle }))!.event!._id;
    const titleOf = async (id: typeof person) => (await asOwner.query(api.projects.tree, { bookId }))!.find((i) => i._id === id)?.title;

    await asOwner.mutation(api.projects.rename, { itemId: person, title: " Selin  Aras " });
    expect((await asOwner.query(api.entities.get, { entityId }))?.name).toBe("Selin Aras");
    // The tree names the entity a document stands for, so a text can find the page of a character.
    expect((await asOwner.query(api.projects.tree, { bookId }))!.map((i) => [i._id, i.entityId])).toEqual(expect.arrayContaining([[person, entityId], [battle, null]]));
    expect(await titleOf(person)).toBe("Selin Aras");
    await asOwner.mutation(api.projects.rename, { itemId: battle, title: "Büyük savaş" });
    expect((await asOwner.query(api.events.list, { bookId })).map((e) => e.title)).toEqual(["Büyük savaş"]);

    // Edited in the entity's own form (or on the timeline), the document follows.
    await asOwner.mutation(api.entities.update, { entityId, name: "Selin Kara" });
    expect(await titleOf(person)).toBe("Selin Kara");
    await asOwner.mutation(api.events.update, { eventId, title: "Savaşın sonu" });
    expect(await titleOf(battle)).toBe("Savaşın sonu");

    // A record needs a name.
    await expect(asOwner.mutation(api.projects.rename, { itemId: person, title: "   " })).rejects.toThrow();
    await expect(asOwner.mutation(api.projects.rename, { itemId: battle, title: "" })).rejects.toThrow();
    expect(await titleOf(person)).toBe("Selin Kara");
  });

  test("deleting a document deletes its record; a record another writing uses only leaves this one", async () => {
    const { t, asOwner, bookId } = await setup();
    const folder = await asOwner.mutation(api.projects.create, { bookId, type: "folder", title: "Hepsi" });
    const alone = await asOwner.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "Yalnız", record: "character" });
    const shared = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Ortak", record: "place" });
    await asOwner.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "Olay", record: "event" });
    const aloneId = (await asOwner.query(api.projects.get, { itemId: alone }))!.entityId!;
    const sharedId = (await asOwner.query(api.projects.get, { itemId: shared }))!.entityId!;
    const other = await asOwner.mutation(api.books.create, { title: "Öteki", visibility: "private" });
    await asOwner.mutation(api.entities.attachToBook, { bookId: other, entityId: sharedId });

    // The folder takes the records inside it.
    expect(await asOwner.mutation(api.projects.remove, { itemId: folder })).toBe(3);
    expect(await t.run((ctx) => ctx.db.get(aloneId))).toBeNull();
    expect(await asOwner.query(api.events.list, { bookId })).toEqual([]);

    await asOwner.mutation(api.projects.remove, { itemId: shared });
    expect(await t.run((ctx) => ctx.db.get(sharedId))).not.toBeNull();
    expect(await asOwner.query(api.entities.listForBook, { bookId })).toEqual([]);
    expect((await asOwner.query(api.entities.listForBook, { bookId: other })).map((e) => e._id)).toEqual([sharedId]);
    expect(await asOwner.query(api.projects.tree, { bookId })).toEqual([]);
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.chapterCount).toBe(0);
  });

  test("a record deleted or taken out of the book takes its document with it", async () => {
    const { t, asOwner, bookId } = await setup();
    const a = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "A", record: "character" });
    const b = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "B", record: "creature" });
    const c = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "C", record: "event" });
    const text1 = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Not" });
    await asOwner.mutation(api.projects.saveContent, { itemId: text1, content: linkTo(a, "A") });
    const entityOf = async (id: typeof a) => (await asOwner.query(api.projects.get, { itemId: id }))!.entityId!;

    await asOwner.mutation(api.entities.remove, { entityId: await entityOf(a) });
    expect((await asOwner.query(api.projects.tree, { bookId }))!.map((i) => i._id).sort()).toEqual([b, c, text1].sort());
    // The link to it went too.
    expect((await asOwner.query(api.projects.get, { itemId: text1 }))?.links).toEqual([]);

    await asOwner.mutation(api.entities.detachFromBook, { bookId, entityId: await entityOf(b) });
    expect((await asOwner.query(api.projects.tree, { bookId }))!.map((i) => i._id).sort()).toEqual([c, text1].sort());

    const eventId = (await asOwner.query(api.projects.get, { itemId: c }))!.event!._id;
    await asOwner.mutation(api.events.remove, { eventId });
    expect((await asOwner.query(api.projects.tree, { bookId }))!.map((i) => i._id)).toEqual([text1]);
    expect((await asOwner.query(api.projects.get, { itemId: text1 }))?.record).toBeNull();
    expect((await asOwner.query(api.projects.get, { itemId: text1 }))?.event).toBeNull();
    expect((await t.run((ctx) => ctx.db.get(bookId)))?.chapterCount).toBe(1);
  });

  test("only the owner makes or changes records; text kinds stay text", async () => {
    const { t, authApi, asOwner, bookId } = await setup();
    const item = await asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "Selin", record: "character" });
    const { t: asStranger } = await signInAsNewUser(t, authApi);
    await expect(asStranger.mutation(api.projects.create, { bookId, type: "doc", title: "x", record: "character" })).rejects.toThrow();
    await expect(asStranger.mutation(api.projects.create, { bookId, type: "doc", title: "x", record: "event" })).rejects.toThrow();
    await expect(asStranger.mutation(api.projects.rename, { itemId: item, title: "Ele geçirildi" })).rejects.toThrow();
    await expect(asStranger.mutation(api.projects.remove, { itemId: item })).rejects.toThrow();
    // A folder is never a record, and a record needs a name.
    await expect(asOwner.mutation(api.projects.create, { bookId, type: "folder", title: "x", record: "character" })).rejects.toThrow();
    await expect(asOwner.mutation(api.projects.create, { bookId, type: "doc", title: "  ", record: "character" })).rejects.toThrow();
    expect((await asOwner.query(api.entities.listForBook, { bookId })).map((e) => e.name)).toEqual(["Selin"]);

    // Seen from outside it is read-only.
    const publicBook = await asOwner.mutation(api.books.create, { title: "Açık", kind: "project", visibility: "public" });
    const shown = await asOwner.mutation(api.projects.create, { bookId: publicBook, type: "doc", title: "Aras", record: "character" });
    expect(await asStranger.query(api.projects.get, { itemId: shown })).toMatchObject({ record: "character", recordEditable: false, canWrite: false });
  });

  test("research and idea folders still make text documents", async () => {
    const { asOwner, bookId } = await setup();
    const folder = await asOwner.mutation(api.projects.create, { bookId, type: "folder", title: "Araştırma", preset: "lore" });
    const doc = await asOwner.mutation(api.projects.create, { bookId, parentId: folder, type: "doc", title: "Kaynak", content: text("bir iki üç") });
    await asOwner.mutation(api.projects.saveContent, { itemId: doc, content: text("bir iki üç dört") });
    expect(await asOwner.query(api.projects.get, { itemId: doc })).toMatchObject({ record: null, entityId: null, event: null, words: 4, recordEditable: false });
    expect(await asOwner.query(api.entities.listForBook, { bookId })).toEqual([]);
  });
});
