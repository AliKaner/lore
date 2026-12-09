import { mutation, query } from "./lib/functions";
import { v } from "convex/values";
import { requireUserId } from "./users";
import { rateLimiter } from "./rateLimit";
import { MAX_UNCLAIMED, UPLOAD_ERRORS, claimUpload, deleteOwnedBlob, registerUpload } from "./uploads";

export const generateUploadUrl = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const status = await rateLimiter.limit(ctx, "uploadUrl", { key: userId });
    if (!status.ok) throw new Error("Çok hızlı gidiyorsun, birazdan tekrar dene.");
    const waiting = await ctx.db
      .query("uploads")
      .withIndex("by_user_and_claimed", (q) => q.eq("userId", userId).eq("claimed", false))
      .take(MAX_UNCLAIMED);
    if (waiting.length >= MAX_UNCLAIMED) throw new Error(UPLOAD_ERRORS.tooMany);
    return await ctx.storage.generateUploadUrl();
  },
});

// Called right after the file is uploaded: it becomes the caller's, and a
// file that isn't an acceptable picture is deleted. The message comes back
// (not thrown) so the delete is kept.
export const register = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    return { error: await registerUpload(ctx, userId, args.storageId) };
  },
});

export const getUrl = query({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => await ctx.storage.getUrl(args.storageId),
});

export const setAvatar = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const user = await ctx.db.get(userId);
    await claimUpload(ctx, userId, args.storageId);
    await ctx.db.patch(userId, { avatarStorageId: args.storageId });
    const previous = user?.avatarStorageId;
    if (previous && previous !== args.storageId) await deleteOwnedBlob(ctx, userId, previous);
    return null;
  },
});

export const setWallpaper = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const user = await ctx.db.get(userId);
    await claimUpload(ctx, userId, args.storageId);
    await ctx.db.patch(userId, { wallpaperStorageId: args.storageId });
    const previous = user?.wallpaperStorageId;
    if (previous && previous !== args.storageId) await deleteOwnedBlob(ctx, userId, previous);
    return null;
  },
});

export const setBookCover = mutation({
  args: { bookId: v.id("books"), storageId: v.id("_storage") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (!book || book.ownerId !== userId) {
      throw new Error("Bu kitabın kapağını değiştiremezsin.");
    }
    await claimUpload(ctx, userId, args.storageId);
    await ctx.db.patch(args.bookId, { coverStorageId: args.storageId });
    const previous = book.coverStorageId;
    if (previous && previous !== args.storageId) await deleteOwnedBlob(ctx, userId, previous);
    return null;
  },
});
