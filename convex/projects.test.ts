/// <reference types="vite/client" />
import { describe, expect, test } from "vitest";
import { api } from "./_generated/api";
import { setupTest, signInAsNewUser } from "./testUtils.test";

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

  test("only a project has an inside", async () => {
    const { t, authApi } = setupTest(modules);
    const { t: asOwner } = await signInAsNewUser(t, authApi);
    const book = await asOwner.mutation(api.books.create, { title: "Kitap", visibility: "private" });
    await expect(asOwner.mutation(api.projects.create, { bookId: book, type: "doc", title: "x" })).rejects.toThrow();
  });
});
