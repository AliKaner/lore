import { getAuthUserId } from "@convex-dev/auth/server";
import { components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx } from "./lib/functions";

// A private writing (diary, journal, unshared draft) is visible only to its
// owner. Everything inside it — chapters, cast, comments — follows the book.
export function canViewBook(book: Doc<"books">, viewerId: Id<"users"> | null) {
  if (book.trashedAt !== undefined) return book.ownerId === viewerId;
  return book.visibility === "public" || book.ownerId === viewerId;
}

// Whether someone writes this writing together with its owner. An invitation
// not yet accepted ("pending") gives nothing; rows without a status are
// co-authors from before invitations existed.
export async function isMember(ctx: QueryCtx, bookId: Id<"books">, userId: Id<"users"> | null) {
  if (userId === null) return false;
  const row = await ctx.db
    .query("bookMembers")
    .withIndex("by_book_and_user", (q) => q.eq("bookId", bookId).eq("userId", userId))
    .unique();
  return row !== null && row.status !== "pending";
}

// The owner and the co-authors may write in a writing.
export async function canWriteBook(ctx: QueryCtx, book: Doc<"books">, userId: Id<"users"> | null) {
  if (userId === null) return false;
  if (book.trashedAt !== undefined) return book.ownerId === userId;
  return book.ownerId === userId || (await isMember(ctx, book._id, userId));
}

// Co-authors see a private writing as its owner does.
export async function viewableBook(
  ctx: QueryCtx,
  bookId: Id<"books">,
  viewerId: Id<"users"> | null,
) {
  const book = await ctx.db.get(bookId);
  if (book === null) return null;
  if (canViewBook(book, viewerId)) return book;
  if (book.trashedAt !== undefined) return null;
  if (await isMember(ctx, bookId, viewerId)) return book;
  if (await isBetaReader(ctx, bookId, viewerId)) return book;
  return (await isGroupReader(ctx, bookId, viewerId)) ? book : null;
}

// What leaves the server about a writing: the document without its internal
// fields. `betaToken` is the beta-reader invitation secret — only
// `beta.panel` hands it out, and only to the owner. The ranking numbers
// (convex/popularity.ts) are bookkeeping that changes behind the reader's back.
export function publicBook(book: Doc<"books">) {
   
  const { betaToken, trashedVisibility, popScore, trendScore, lastPopAt, ...rest } = book;
  return rest;
}

// Writings as lists show them: with their writer's username (null when the
// account has none), looked up once per writer.
export async function withAuthors(ctx: QueryCtx, books: Doc<"books">[]) {
  const names = new Map<Id<"users">, string | null>();
  const shown = [];
  for (const book of books) {
    if (!names.has(book.ownerId)) {
      names.set(
        book.ownerId,
        (await ctx.runQuery(components.authUsername.public.getUsername, { userId: book.ownerId })) as string | null,
      );
    }
    shown.push({ ...publicBook(book), author: names.get(book.ownerId) ?? null });
  }
  return shown;
}

// Whether someone was let in as a beta reader.
export async function isBetaReader(ctx: QueryCtx, bookId: Id<"books">, userId: Id<"users"> | null) {
  if (userId === null) return false;
  const row = await ctx.db
    .query("betaReaders")
    .withIndex("by_book_and_user", (q) => q.eq("bookId", bookId).eq("userId", userId))
    .unique();
  return row !== null;
}

// Whether someone sits (accepted, not merely invited) in a reading group the
// writing's owner has shared it with. Leaving or being removed, the group
// being deleted and the writing being unshared all delete the rows read
// here, so the access ends with them (convex/groups.ts).
export async function isGroupReader(ctx: QueryCtx, bookId: Id<"books">, userId: Id<"users"> | null) {
  if (userId === null) return false;
  const shares = await ctx.db
    .query("groupBooks")
    .withIndex("by_book", (q) => q.eq("bookId", bookId))
    .take(50);
  for (const share of shares) {
    const seat = await ctx.db
      .query("groupMembers")
      .withIndex("by_group_and_user", (q) => q.eq("groupId", share.groupId).eq("userId", userId))
      .unique();
    if (seat?.status === "accepted") return true;
  }
  return false;
}

// Whether the viewer may see a chapter: its book must be visible, and a draft
// only to whoever wrote it. A branch author keeps access to their own text
// even if the book later turns private.
export async function canViewChapter(
  ctx: QueryCtx,
  chapter: Doc<"chapters">,
  viewerId: Id<"users"> | null,
) {
  if (chapter.authorId === viewerId) return true;
  if (chapter.status !== "published") return false;
  return (await viewableBook(ctx, chapter.bookId, viewerId)) !== null;
}

export async function optionalUserId(ctx: QueryCtx) {
  return await getAuthUserId(ctx);
}
