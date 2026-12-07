import { mutation, query, type MutationCtx, type QueryCtx } from "./lib/functions";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { requireUserId } from "./users";
import { workLogKindValidator } from "./workLogKinds";

const entryValidator = v.object({
  _id: v.id("workLogEntries"),
  day: v.string(),
  kind: workLogKindValidator,
  title: v.string(),
  body: v.string(),
  done: v.boolean(),
  people: v.string(),
  outcome: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
});

const fields = {
  day: v.string(),
  kind: workLogKindValidator,
  title: v.string(),
  body: v.string(),
  people: v.optional(v.string()),
  outcome: v.optional(v.string()),
};

async function ownDiary(ctx: QueryCtx | MutationCtx, bookId: Id<"books">, userId: Id<"users">) {
  const book = await ctx.db.get(bookId);
  if (!book || book.ownerId !== userId || (book.kind !== "diary" && book.kind !== "journal")) throw new Error("Bu yazı bir iş günlüğü değil.");
  return book;
}

function clean(args: { title: string; body: string; people?: string; outcome?: string }) {
  const title = args.title.trim().slice(0, 160);
  const body = args.body.trim().slice(0, 10_000);
  const people = (args.people ?? "").trim().slice(0, 300);
  const outcome = (args.outcome ?? "").trim().slice(0, 4_000);
  if (!title && !body && !outcome) throw new Error("İş günlüğü kaydı boş olamaz.");
  return { title: title || "Kısa not", body, people: people || undefined, outcome: outcome || undefined };
}

export const list = query({
  args: { bookId: v.id("books") },
  returns: v.array(entryValidator),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    await ownDiary(ctx, args.bookId, userId);
    const rows = await ctx.db
      .query("workLogEntries")
      .withIndex("by_book_and_day", (q) => q.eq("bookId", args.bookId))
      .order("desc")
      .take(500);
    return rows.map((row) => ({
      _id: row._id,
      day: row.day,
      kind: row.kind,
      title: row.title,
      body: row.body,
      done: row.done ?? false,
      people: row.people ?? "",
      outcome: row.outcome ?? "",
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
  },
});

export const create = mutation({
  args: { bookId: v.id("books"), ...fields },
  returns: v.id("workLogEntries"),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    await ownDiary(ctx, args.bookId, userId);
    const now = Date.now();
    return await ctx.db.insert("workLogEntries", {
      bookId: args.bookId,
      ownerId: userId,
      day: args.day.slice(0, 10),
      kind: args.kind,
      ...clean(args),
      done: args.kind === "task" ? false : undefined,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const update = mutation({
  args: { entryId: v.id("workLogEntries"), ...fields },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const entry = await ctx.db.get(args.entryId);
    if (!entry || entry.ownerId !== userId) throw new Error("Bu kaydı düzenleyemezsin.");
    await ctx.db.patch(args.entryId, {
      day: args.day.slice(0, 10),
      kind: args.kind,
      ...clean(args),
      done: args.kind === "task" ? (entry.done ?? false) : undefined,
      updatedAt: Date.now(),
    });
    return null;
  },
});

// Ticks a task off (or back on).
export const setDone = mutation({
  args: { entryId: v.id("workLogEntries"), done: v.boolean() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const entry = await ctx.db.get(args.entryId);
    if (!entry || entry.ownerId !== userId || entry.kind !== "task") throw new Error("Bu görevi güncelleyemezsin.");
    await ctx.db.patch(args.entryId, { done: args.done, updatedAt: Date.now() });
    return null;
  },
});

export const remove = mutation({
  args: { entryId: v.id("workLogEntries") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const entry = await ctx.db.get(args.entryId);
    if (!entry || entry.ownerId !== userId) throw new Error("Bu kaydı silemezsin.");
    await ctx.db.delete(args.entryId);
    return null;
  },
});
