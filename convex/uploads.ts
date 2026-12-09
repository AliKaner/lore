import { internalMutation, type MutationCtx } from "./lib/functions";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { MAX_IMAGE_BYTES, isImageType } from "./imageTypes";

// Who uploaded which stored file. A storage id shows up in public records
// (a cover, an avatar), so knowing it must not be enough to attach the file
// to your own record and then delete it by removing that record: every
// mutation that accepts a storage id goes through claimUpload, and every
// delete of a file goes through deleteOwnedBlob.

// Unattached uploads one person may hold at a time.
export const MAX_UNCLAIMED = 40;
// How long an upload may wait to be attached before it is swept.
const UNCLAIMED_MS = 24 * 60 * 60 * 1000;
// Files with no owner row are swept once they are older than this (the
// window leaves time to run migrations:backfillUploads after a deploy).
const ORPHAN_MS = 24 * 60 * 60 * 1000;
// Each sweep looks back this far past ORPHAN_MS (the cron runs every 6 hours,
// so one missed run is still covered).
const ORPHAN_WINDOW_MS = 12 * 60 * 60 * 1000;
const BATCH = 100;

export const UPLOAD_ERRORS = {
  foreign: "Bu görsel sana ait değil.",
  missing: "Görsel bulunamadı; tekrar yüklemeyi dene.",
  type: "Yalnızca PNG, JPEG, WebP, GIF ve AVIF görseller yüklenebilir.",
  size: "Görsel 10 MB'tan büyük olamaz.",
  tooMany: "Tamamlanmamış çok fazla yüklemen var; birazdan tekrar dene.",
} as const;

type Registered = { row: Doc<"uploads">; error: null } | { row: null; error: string; discard: boolean };

async function rowOf(ctx: MutationCtx, storageId: Id<"_storage">) {
  return await ctx.db
    .query("uploads")
    .withIndex("by_storage", (q) => q.eq("storageId", storageId))
    .unique();
}

// Makes the uploader the owner of a file, if it is a fresh, acceptable
// picture nobody else owns. `discard` says the file itself is no good.
async function register(ctx: MutationCtx, userId: Id<"users">, storageId: Id<"_storage">): Promise<Registered> {
  const existing = await rowOf(ctx, storageId);
  if (existing) {
    return existing.userId === userId
      ? { row: existing, error: null }
      : { row: null, error: UPLOAD_ERRORS.foreign, discard: false };
  }
  const meta = await ctx.db.system.get("_storage", storageId);
  if (!meta) return { row: null, error: UPLOAD_ERRORS.missing, discard: false };
  if (!isImageType(meta.contentType ?? "")) return { row: null, error: UPLOAD_ERRORS.type, discard: true };
  if (meta.size > MAX_IMAGE_BYTES) return { row: null, error: UPLOAD_ERRORS.size, discard: true };
  const rowId = await ctx.db.insert("uploads", {
    storageId,
    userId,
    createdAt: Date.now(),
    claimed: false,
    contentType: meta.contentType,
    size: meta.size,
  });
  return { row: (await ctx.db.get(rowId))!, error: null };
}

// The file is not an acceptable picture: it is deleted, and the message is
// returned (not thrown, which would roll the delete back).
export async function registerUpload(ctx: MutationCtx, userId: Id<"users">, storageId: Id<"_storage">) {
  const result = await register(ctx, userId, storageId);
  if (result.error !== null) {
    if (result.discard) await ctx.storage.delete(storageId);
    return result.error;
  }
  return null;
}

// Every mutation that accepts a storage id calls this first: the file must
// be the caller's own (or fresh and acceptable, which makes it theirs).
export async function claimUpload(ctx: MutationCtx, userId: Id<"users">, storageId: Id<"_storage">) {
  const result = await register(ctx, userId, storageId);
  if (result.error !== null) throw new Error(result.error);
  if (!result.row.claimed) await ctx.db.patch(result.row._id, { claimed: true });
}

async function dropFile(ctx: MutationCtx, storageId: Id<"_storage">) {
  if (await ctx.db.system.get("_storage", storageId)) await ctx.storage.delete(storageId);
}

// Deletes a file the record's owner uploaded. A file that is someone else's
// (or that predates ownership tracking) is left alone.
export async function deleteOwnedBlob(ctx: MutationCtx, ownerId: Id<"users">, storageId: Id<"_storage">) {
  const row = await rowOf(ctx, storageId);
  if (!row || row.userId !== ownerId) return;
  await ctx.db.delete(row._id);
  await dropFile(ctx, storageId);
}

// A file that already exists with no row (kept by the server itself, like a
// classic's cover, or from before uploads were tracked), owned by the account
// the record belongs to.
export async function adoptUpload(ctx: MutationCtx, ownerId: Id<"users">, storageId: Id<"_storage">) {
  if (await rowOf(ctx, storageId)) return;
  const meta = await ctx.db.system.get("_storage", storageId);
  if (!meta) return;
  await ctx.db.insert("uploads", {
    storageId,
    userId: ownerId,
    createdAt: Date.now(),
    claimed: true,
    contentType: meta.contentType,
    size: meta.size,
  });
}

// The record changed hands: so did its file.
export async function transferUpload(ctx: MutationCtx, storageId: Id<"_storage">, newOwnerId: Id<"users">) {
  const row = await rowOf(ctx, storageId);
  if (row && row.userId !== newOwnerId) await ctx.db.patch(row._id, { userId: newOwnerId });
}

// Registered, never attached, and a day old.
export const sweepUnclaimed = internalMutation({
  args: {},
  handler: async (ctx) => {
    const stale = await ctx.db
      .query("uploads")
      .withIndex("by_claimed_and_created", (q) => q.eq("claimed", false).lt("createdAt", Date.now() - UNCLAIMED_MS))
      .take(BATCH);
    for (const row of stale) {
      await ctx.db.delete(row._id);
      await dropFile(ctx, row.storageId);
    }
    if (stale.length === BATCH) await ctx.scheduler.runAfter(0, internal.uploads.sweepUnclaimed, {});
    return null;
  },
});

// Files nobody ever registered or attached (a raw upload to an upload URL, a
// rejected file whose attach threw). Looks at a window of files a day old.
export const sweepOrphanFiles = internalMutation({
  args: {
    from: v.optional(v.number()),
    to: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    const to = args.to ?? Date.now() - ORPHAN_MS;
    const from = args.from ?? to - ORPHAN_WINDOW_MS;
    const page = await ctx.db.system
      .query("_storage")
      .withIndex("by_creation_time", (q) => q.gte("_creationTime", from).lt("_creationTime", to))
      .paginate({ cursor: args.cursor ?? null, numItems: BATCH });
    for (const file of page.page) {
      if (!(await rowOf(ctx, file._id))) await ctx.storage.delete(file._id);
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.uploads.sweepOrphanFiles, { from, to, cursor: page.continueCursor });
    }
    return null;
  },
});

// Everything one person uploaded, for when their account is deleted. True
// while there may be more.
export async function dropUploadsOf(ctx: MutationCtx, userId: Id<"users">) {
  const rows = await ctx.db
    .query("uploads")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(BATCH);
  for (const row of rows) {
    await ctx.db.delete(row._id);
    await dropFile(ctx, row.storageId);
  }
  return rows.length === BATCH;
}
