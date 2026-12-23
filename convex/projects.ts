import { mutation, query, type MutationCtx } from "./lib/functions";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { requireUserId } from "./users";
import { canWriteBook, optionalUserId, viewableBook } from "./access";
import { wordsIn } from "./versions";
import { searchTextOf } from "./searchText";
import { recordWriting } from "./goals";
import { cleanName, createEntity, deleteEntity, detachEntity, sheetSystemValidator } from "./entities";
import { cleanEventTitle, createEvent, deleteEvent } from "./events";
import { MAX_ITEMS, deleteItem, itemsOf, refreshStats } from "./projectRecords";
import { isProjectColor, isProjectIcon, isProjectPreset, projectRecordValidator } from "./projectStyle";

// A "project" writing is a tree: folders, and documents inside them, in the
// writer's own order. Documents link to each other with links to `#doc-<id>`;
// the links are read from the text whenever it is saved, so each document can
// show what it points at and what points at it.

export const LIMITS = { items: MAX_ITEMS, depth: 8, title: 160, content: 400_000 };

const DOC_LINK = /#doc-([A-Za-z0-9;]{4,64})/g;

async function writableProject(ctx: MutationCtx, bookId: Id<"books">) {
  const userId = await requireUserId(ctx);
  const book = await ctx.db.get(bookId);
  if (!book || book.kind !== "project" || !(await canWriteBook(ctx, book, userId))) {
    throw new Error("Bu projeyi düzenleyemezsin.");
  }
  return { userId, book };
}

async function itemFor(ctx: MutationCtx, itemId: Id<"projectItems">) {
  const item = await ctx.db.get(itemId);
  if (!item) throw new Error("Bu öğe bulunamadı.");
  const { userId, book } = await writableProject(ctx, item.bookId);
  return { userId, item, book };
}

// Only the colours, icons and kinds the workspace knows; folders alone have a kind.
function cleanStyle(args: { type?: "folder" | "doc"; color?: string; icon?: string; preset?: string }) {
  if (args.color !== undefined && !isProjectColor(args.color)) throw new Error("Bu renk yok.");
  if (args.icon !== undefined && !isProjectIcon(args.icon)) throw new Error("Bu simge yok.");
  if (args.preset !== undefined && (!isProjectPreset(args.preset) || args.type === "doc")) throw new Error("Bu klasör türü yok.");
  return { color: args.color, icon: args.icon, preset: args.preset };
}

function cleanTitle(title: string) {
  const value = title.trim();
  if (value.length > LIMITS.title) throw new Error("Ad çok uzun.");
  return value;
}

function depthOf(items: Map<Id<"projectItems">, Doc<"projectItems">>, parentId: Id<"projectItems"> | undefined) {
  let depth = 0;
  for (let at = parentId; at; at = items.get(at)?.parentId) {
    depth += 1;
    if (depth > LIMITS.depth + 1) break;
  }
  return depth;
}

// The entity or event a document stands for. Only its writer may change it.
async function ownRecord(ctx: MutationCtx, item: Doc<"projectItems">, userId: Id<"users">) {
  const entity = item.entityId ? await ctx.db.get(item.entityId) : null;
  const event = item.eventId ? await ctx.db.get(item.eventId) : null;
  if (entity && entity.creatorId !== userId) throw new Error("Bunu düzenleyemezsin.");
  if (event && event.creatorId !== userId) throw new Error("Bunu düzenleyemezsin.");
  return { entity, event };
}

// Deleting a record's document deletes the record, unless another of the
// writer's writings still names it: then it only leaves this one.
async function releaseRecord(ctx: MutationCtx, item: Doc<"projectItems">, userId: Id<"users">) {
  const { entity, event } = await ownRecord(ctx, item, userId);
  if (event) await deleteEvent(ctx, event);
  if (!entity) return;
  const books = await ctx.db.query("bookEntities").withIndex("by_entity", (q) => q.eq("entityId", entity._id)).take(2);
  if (books.some((link) => link.bookId !== item.bookId)) await detachEntity(ctx, item.bookId, entity._id);
  else await deleteEntity(ctx, entity);
}

// The folders and documents, without their text.
export const tree = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const book = await viewableBook(ctx, args.bookId, await optionalUserId(ctx));
    if (!book || book.kind !== "project") return null;
    const items = await ctx.db.query("projectItems").withIndex("by_book", (q) => q.eq("bookId", args.bookId)).take(LIMITS.items);
    return items
      .map((item) => ({
        _id: item._id,
        parentId: item.parentId ?? null,
        type: item.type,
        title: item.title,
        order: item.order,
        words: item.words,
        color: item.color ?? null,
        icon: item.icon ?? null,
        preset: item.preset ?? null,
        record: item.recordKind ?? null,
        entityId: item.entityId ?? null,
      }))
      .sort((a, b) => a.order - b.order);
  },
});

// Every link between the project's documents, for its map.
export const links = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const book = await viewableBook(ctx, args.bookId, await optionalUserId(ctx));
    if (!book || book.kind !== "project") return null;
    const rows = await ctx.db.query("projectLinks").withIndex("by_book", (q) => q.eq("bookId", args.bookId)).take(2000);
    return rows.map((row) => ({ from: row.fromId, to: row.toId }));
  },
});

// One document with its text (or its record), what it links to and what links to it.
export const get = query({
  args: { itemId: v.id("projectItems") },
  handler: async (ctx, args) => {
    const item = await ctx.db.get(args.itemId);
    if (!item) return null;
    const viewerId = await optionalUserId(ctx);
    const book = await viewableBook(ctx, item.bookId, viewerId);
    if (!book || book.kind !== "project") return null;
    const named = async (ids: Id<"projectItems">[]) => {
      const rows = await Promise.all(ids.map((id) => ctx.db.get(id)));
      return rows.filter((row): row is Doc<"projectItems"> => row !== null).map((row) => ({ _id: row._id, title: row.title }));
    };
    const out = await ctx.db.query("projectLinks").withIndex("by_from", (q) => q.eq("fromId", item._id)).take(100);
    const into = await ctx.db.query("projectLinks").withIndex("by_to", (q) => q.eq("toId", item._id)).take(100);
    const event = item.eventId ? await ctx.db.get(item.eventId) : null;
    const entity = item.entityId ? await ctx.db.get(item.entityId) : null;
    return {
      _id: item._id,
      bookId: item.bookId,
      type: item.type,
      title: item.title,
      content: item.content,
      words: item.words,
      color: item.color ?? null,
      icon: item.icon ?? null,
      record: item.recordKind ?? null,
      entityId: entity?._id ?? null,
      // Only the record's own writer changes it; the others read it.
      recordEditable: (entity ?? event)?.creatorId === viewerId,
      event: event
        ? {
            _id: event._id,
            title: event.title,
            year: event.year ?? null,
            dateLabel: event.dateLabel ?? null,
            description: event.description ?? null,
          }
        : null,
      canWrite: await canWriteBook(ctx, book, viewerId),
      links: await named(out.map((link) => link.toId)),
      backlinks: await named(into.map((link) => link.fromId)),
    };
  },
});

export const create = mutation({
  args: {
    bookId: v.id("books"),
    parentId: v.optional(v.id("projectItems")),
    type: v.union(v.literal("folder"), v.literal("doc")),
    title: v.string(),
    // What a new document starts with (a folder's template); empty if unset.
    content: v.optional(v.string()),
    color: v.optional(v.string()),
    icon: v.optional(v.string()),
    preset: v.optional(v.string()),
    // Makes the document a real record (a character, a place, an event…)
    // named `title`, instead of a page of text.
    record: v.optional(projectRecordValidator),
    // A character record can start with a game sheet (D&D, Pathfinder…).
    sheet: v.optional(sheetSystemValidator),
  },
  handler: async (ctx, args) => {
    const { userId } = await writableProject(ctx, args.bookId);
    if (args.sheet !== undefined && args.record !== "character") throw new Error("Yalnızca bir karakterin oyun sayfası olabilir.");
    const style = cleanStyle(args);
    if (args.record !== undefined && args.type !== "doc") throw new Error("Yalnızca bir belge kayıt olabilir.");
    const content = args.type === "doc" && args.record === undefined ? (args.content ?? "") : "";
    if (content.length > LIMITS.content) throw new Error("Belge çok uzun.");
    const words = content ? wordsIn(content) : 0;
    const items = await itemsOf(ctx, args.bookId);
    if (items.length >= LIMITS.items) throw new Error("Bir projede en fazla 500 öğe olabilir.");
    const byId = new Map(items.map((item) => [item._id, item]));
    if (args.parentId) {
      const parent = byId.get(args.parentId);
      if (!parent || parent.type !== "folder") throw new Error("Buraya eklenemez.");
      if (depthOf(byId, args.parentId) >= LIMITS.depth) throw new Error("Klasörler en fazla 8 kat iç içe olabilir.");
    }
    let title = cleanTitle(args.title);
    let record: Pick<Doc<"projectItems">, "recordKind" | "entityId" | "eventId"> = {};
    if (args.record === "event") {
      title = cleanEventTitle(args.title);
      record = { recordKind: "event", eventId: await createEvent(ctx, userId, { title, bookId: args.bookId }) };
    } else if (args.record !== undefined) {
      // The same entity the world page makes: part of this writing and its worlds.
      title = cleanName(args.title);
      record = { recordKind: args.record, entityId: await createEntity(ctx, userId, { kind: args.record, name: title, bookId: args.bookId, sheet: args.sheet }) };
    }
    const siblings = items.filter((item) => item.parentId === args.parentId);
    const now = Date.now();
    const id = await ctx.db.insert("projectItems", {
      bookId: args.bookId,
      parentId: args.parentId,
      type: args.type,
      title,
      content,
      searchText: content ? searchTextOf(content) : undefined,
      order: siblings.reduce((max, item) => Math.max(max, item.order), 0) + 1,
      words,
      ...style,
      ...record,
      createdAt: now,
      updatedAt: now,
    });
    await refreshStats(ctx, args.bookId);
    return id;
  },
});

// A document that is a record renames the record too, under its cleaned name.
export const rename = mutation({
  args: { itemId: v.id("projectItems"), title: v.string() },
  handler: async (ctx, args) => {
    const { userId, item } = await itemFor(ctx, args.itemId);
    const { entity, event } = await ownRecord(ctx, item, userId);
    let title: string;
    if (entity) {
      title = cleanName(args.title);
      await ctx.db.patch(entity._id, { name: title, updatedAt: Date.now() });
    } else if (event) {
      title = cleanEventTitle(args.title);
      await ctx.db.patch(event._id, { title });
    } else {
      title = cleanTitle(args.title);
    }
    await ctx.db.patch(item._id, { title, updatedAt: Date.now() });
    return null;
  },
});

// Dresses an item up: a colour, an icon, and for a folder its kind. Passing
// null clears one; leaving one out keeps it.
export const style = mutation({
  args: {
    itemId: v.id("projectItems"),
    color: v.optional(v.union(v.string(), v.null())),
    icon: v.optional(v.union(v.string(), v.null())),
    preset: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const { item } = await itemFor(ctx, args.itemId);
    const patch: Partial<Doc<"projectItems">> = {};
    const next = cleanStyle({
      type: item.type,
      color: args.color ?? undefined,
      icon: args.icon ?? undefined,
      preset: args.preset ?? undefined,
    });
    if (args.color !== undefined) patch.color = next.color;
    if (args.icon !== undefined) patch.icon = next.icon;
    if (args.preset !== undefined) patch.preset = next.preset;
    await ctx.db.patch(item._id, { ...patch, updatedAt: Date.now() });
    return null;
  },
});

// Saves a document's text and keeps its links up to date.
export const saveContent = mutation({
  args: { itemId: v.id("projectItems"), content: v.string() },
  handler: async (ctx, args) => {
    const { item } = await itemFor(ctx, args.itemId);
    const userId = await requireUserId(ctx);
    if (item.type !== "doc") throw new Error("Klasörün metni olmaz.");
    if (item.recordKind !== undefined) throw new Error("Bu kaydın metni olmaz.");
    if (args.content.length > LIMITS.content) throw new Error("Belge çok uzun.");
    const words = wordsIn(args.content);
    await ctx.db.patch(item._id, {
      content: args.content,
      ...(args.content !== item.content ? { searchText: searchTextOf(args.content) } : {}),
      words,
      updatedAt: Date.now(),
    });
    await recordWriting(ctx, userId, words - item.words);

    const targets = new Set<Id<"projectItems">>();
    for (const match of args.content.matchAll(DOC_LINK)) {
      const id = ctx.db.normalizeId("projectItems", match[1]);
      if (id && id !== item._id) targets.add(id);
    }
    const known = new Set<Id<"projectItems">>();
    for (const id of targets) {
      if ((await ctx.db.get(id))?.bookId === item.bookId) known.add(id);
    }
    const existing = await ctx.db.query("projectLinks").withIndex("by_from", (q) => q.eq("fromId", item._id)).take(200);
    for (const link of existing) {
      if (known.has(link.toId)) known.delete(link.toId);
      else await ctx.db.delete(link._id);
    }
    for (const toId of known) await ctx.db.insert("projectLinks", { bookId: item.bookId, fromId: item._id, toId });

    await refreshStats(ctx, item.bookId);
    return null;
  },
});

// Puts an item in a folder (or at the top), before another item or last.
export const move = mutation({
  args: {
    itemId: v.id("projectItems"),
    parentId: v.union(v.id("projectItems"), v.null()),
    beforeId: v.optional(v.id("projectItems")),
  },
  handler: async (ctx, args) => {
    const { item } = await itemFor(ctx, args.itemId);
    const items = await itemsOf(ctx, item.bookId);
    const byId = new Map(items.map((row) => [row._id, row]));
    const parentId = args.parentId ?? undefined;
    if (parentId) {
      const parent = byId.get(parentId);
      if (!parent || parent.type !== "folder") throw new Error("Buraya taşınamaz.");
      // Not into itself or something inside it.
      for (let at: Id<"projectItems"> | undefined = parentId; at; at = byId.get(at)?.parentId) {
        if (at === item._id) throw new Error("Bir klasör kendi içine taşınamaz.");
      }
      // The deepest thing inside the moved folder must still fit.
      const below = (id: Id<"projectItems">): number =>
        1 + Math.max(0, ...items.filter((row) => row.parentId === id && row.type === "folder").map((row) => below(row._id)));
      if (depthOf(byId, parentId) + (item.type === "folder" ? below(item._id) : 0) > LIMITS.depth) {
        throw new Error("Klasörler en fazla 8 kat iç içe olabilir.");
      }
    }
    const siblings = items
      .filter((row) => row.parentId === parentId && row._id !== item._id)
      .sort((a, b) => a.order - b.order);
    const at = args.beforeId ? siblings.findIndex((row) => row._id === args.beforeId) : -1;
    siblings.splice(at === -1 ? siblings.length : at, 0, item);
    for (const [index, row] of siblings.entries()) {
      const patch: Partial<Doc<"projectItems">> = {};
      if (row.order !== index + 1) patch.order = index + 1;
      if (row._id === item._id && row.parentId !== parentId) patch.parentId = parentId;
      if (Object.keys(patch).length > 0) await ctx.db.patch(row._id, patch);
    }
    return null;
  },
});

// Deletes an item, and everything in it if it is a folder. A document that is
// a record takes the record with it: a character, place… is deleted unless
// another of the writer's writings still uses it (then it only leaves this
// one); an event is deleted.
export const remove = mutation({
  args: { itemId: v.id("projectItems") },
  handler: async (ctx, args) => {
    const { userId, item } = await itemFor(ctx, args.itemId);
    const items = await itemsOf(ctx, item.bookId);
    const doomed = new Set<Id<"projectItems">>([item._id]);
    let grew = true;
    while (grew) {
      grew = false;
      for (const row of items) {
        if (row.parentId && doomed.has(row.parentId) && !doomed.has(row._id)) {
          doomed.add(row._id);
          grew = true;
        }
      }
    }
    for (const row of items) {
      if (doomed.has(row._id)) await releaseRecord(ctx, row, userId);
    }
    for (const id of doomed) await deleteItem(ctx, id);
    await refreshStats(ctx, item.bookId);
    return doomed.size;
  },
});
