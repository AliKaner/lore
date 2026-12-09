import type { MutationCtx } from "./lib/functions";
import type { Doc, Id } from "./_generated/dataModel";

// What a project's documents share with the records they can stand for. A
// document may be a real entity (a character, a place…) or a timeline event
// instead of text; the entity and event code calls in here, so a renamed or
// deleted record is followed by its document, and this file imports neither.

export const MAX_ITEMS = 500;

export async function itemsOf(ctx: MutationCtx, bookId: Id<"books">) {
  return await ctx.db.query("projectItems").withIndex("by_book", (q) => q.eq("bookId", bookId)).take(MAX_ITEMS + 1);
}

// What the desk shows for a project: how many documents, how many words.
export async function refreshStats(ctx: MutationCtx, bookId: Id<"books">) {
  const items = await itemsOf(ctx, bookId);
  const docs = items.filter((item) => item.type === "doc");
  await ctx.db.patch(bookId, {
    chapterCount: docs.length,
    wordCount: docs.reduce((sum, doc) => sum + doc.words, 0),
    lastEditedAt: Date.now(),
  });
}

// An item, and every link to or from it.
export async function deleteItem(ctx: MutationCtx, itemId: Id<"projectItems">) {
  for (const link of await ctx.db.query("projectLinks").withIndex("by_from", (q) => q.eq("fromId", itemId)).take(200)) await ctx.db.delete(link._id);
  for (const link of await ctx.db.query("projectLinks").withIndex("by_to", (q) => q.eq("toId", itemId)).take(200)) await ctx.db.delete(link._id);
  await ctx.db.delete(itemId);
}

export type RecordRef = { entityId: Id<"entities"> } | { eventId: Id<"events"> };

async function itemsOfRecord(ctx: MutationCtx, record: RecordRef): Promise<Doc<"projectItems">[]> {
  if ("entityId" in record) {
    return await ctx.db.query("projectItems").withIndex("by_entity", (q) => q.eq("entityId", record.entityId)).take(50);
  }
  return await ctx.db.query("projectItems").withIndex("by_event", (q) => q.eq("eventId", record.eventId)).take(50);
}

// The record was renamed: its documents carry the new name.
export async function retitleRecordItems(ctx: MutationCtx, record: RecordRef, title: string) {
  for (const item of await itemsOfRecord(ctx, record)) {
    if (item.title !== title) await ctx.db.patch(item._id, { title, updatedAt: Date.now() });
  }
}

// The record is gone (or no longer in the project's book): so are its
// documents. With `bookId`, only that project's.
export async function dropRecordItems(ctx: MutationCtx, record: RecordRef, bookId?: Id<"books">) {
  const books = new Set<Id<"books">>();
  for (const item of await itemsOfRecord(ctx, record)) {
    if (bookId !== undefined && item.bookId !== bookId) continue;
    await deleteItem(ctx, item._id);
    books.add(item.bookId);
  }
  for (const id of books) await refreshStats(ctx, id);
}
