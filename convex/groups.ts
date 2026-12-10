import { internalMutation, mutation, query, type MutationCtx, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import { components, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { dropGroupInviteNotes, notify } from "./notifications";
import { optionalUserId } from "./access";
import { contentMarks } from "./contentFlags";
import { requireUserId } from "./users";
import { rateLimiter } from "./rateLimit";

// Reading groups: two to twelve writers who read each other's writings to
// catch mistakes. The owner invites by username and nothing is granted until
// the invitee accepts (a "pending" seat lapses after INVITE_DAYS, as a
// co-author invitation does). A member shares one of their own writings with
// the group; from then on every accepted member reads its published chapters
// like a beta reader (isGroupReader in access.ts) and may report spelling
// mistakes (convex/typos.ts). Unsharing, leaving, being removed or the group
// being deleted ends that access, because it deletes the rows it rests on.

const MAX_NAME = 60;
const MAX_DESCRIPTION = 300;
const MAX_NOTE = 200;
const MAX_MEMBERS = 12;
const MAX_BOOKS = 60;
const MAX_OWNED = 10;
const MAX_JOINED = 20;
const INVITE_DAYS = 30;
const INVITE_MS = INVITE_DAYS * 24 * 60 * 60 * 1000;
const BATCH = 200;

// An accepted seat, or an invitation not yet lapsed.
const isLive = (row: Doc<"groupMembers">, now: number) => row.status === "accepted" || now - row.addedAt < INVITE_MS;

async function usernameOf(ctx: QueryCtx, userId: Id<"users">) {
  return (await ctx.runQuery(components.authUsername.public.getUsername, { userId })) as string | null;
}

async function seatOf(ctx: QueryCtx, groupId: Id<"readingGroups">, userId: Id<"users">) {
  return await ctx.db
    .query("groupMembers")
    .withIndex("by_group_and_user", (q) => q.eq("groupId", groupId).eq("userId", userId))
    .unique();
}

// The group, when the viewer sits in it (accepted).
async function groupFor(ctx: QueryCtx, groupId: Id<"readingGroups">, userId: Id<"users"> | null) {
  if (userId === null) return null;
  const group = await ctx.db.get(groupId);
  if (!group) return null;
  const seat = await seatOf(ctx, groupId, userId);
  return seat?.status === "accepted" ? group : null;
}

// Every seat in a group, lapsed invitations included (they are swept when
// someone is invited).
async function seatsOf(ctx: QueryCtx, groupId: Id<"readingGroups">) {
  return await ctx.db
    .query("groupMembers")
    .withIndex("by_group", (q) => q.eq("groupId", groupId))
    .take(100);
}

async function joinedCount(ctx: QueryCtx, userId: Id<"users">) {
  const seats = await ctx.db
    .query("groupMembers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(MAX_JOINED + 1);
  return seats.filter((seat) => seat.status === "accepted").length;
}

// ---------- making and deleting a group ----------

export const create = mutation({
  args: { name: v.string(), description: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const name = args.name.trim();
    const description = args.description?.trim() || undefined;
    if (!name) throw new Error("Grubun adını yaz.");
    if (name.length > MAX_NAME) throw new Error("Grup adı en fazla 60 karakter olabilir.");
    if (description && description.length > MAX_DESCRIPTION) throw new Error("Açıklama en fazla 300 karakter olabilir.");
    if (!(await rateLimiter.limit(ctx, "groupCreate", { key: userId })).ok) {
      throw new Error("Çok fazla grup kurdun, daha sonra tekrar dene.");
    }
    const owned = await ctx.db
      .query("readingGroups")
      .withIndex("by_owner", (q) => q.eq("ownerId", userId))
      .take(MAX_OWNED);
    if (owned.length >= MAX_OWNED) throw new Error("En fazla 10 grup kurabilirsin.");
    if ((await joinedCount(ctx, userId)) >= MAX_JOINED) throw new Error("En fazla 20 grupta olabilirsin.");
    const now = Date.now();
    const groupId = await ctx.db.insert("readingGroups", { ownerId: userId, name, description, createdAt: now });
    await ctx.db.insert("groupMembers", { groupId, userId, addedAt: now, status: "accepted" });
    return groupId;
  },
});

// Sweeps what hangs off a group in bounded batches and deletes the group once
// nothing is left. False while some of it still needs another pass.
export async function deleteGroup(ctx: MutationCtx, groupId: Id<"readingGroups">) {
  const seats = await ctx.db.query("groupMembers").withIndex("by_group", (q) => q.eq("groupId", groupId)).take(BATCH);
  const shares = await ctx.db.query("groupBooks").withIndex("by_group", (q) => q.eq("groupId", groupId)).take(BATCH);
  const notes = await ctx.db.query("notifications").withIndex("by_group", (q) => q.eq("groupId", groupId)).take(BATCH);
  for (const row of seats) await ctx.db.delete(row._id);
  for (const row of shares) await ctx.db.delete(row._id);
  for (const row of notes) await ctx.db.delete(row._id);
  if (seats.length === BATCH || shares.length === BATCH || notes.length === BATCH) return false;
  await ctx.db.delete(groupId);
  return true;
}

// The rest of a deletion that did not fit one transaction. Nobody can reach
// the group meanwhile: its seats are the first to go.
export const purgeGroup = internalMutation({
  args: { groupId: v.id("readingGroups") },
  handler: async (ctx, args) => {
    if (!(await ctx.db.get(args.groupId))) return null;
    if (!(await deleteGroup(ctx, args.groupId))) await ctx.scheduler.runAfter(0, internal.groups.purgeGroup, args);
    return null;
  },
});

export const remove = mutation({
  args: { groupId: v.id("readingGroups") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const group = await ctx.db.get(args.groupId);
    if (!group) return null;
    if (group.ownerId !== userId) throw new Error("Grubu yalnızca sahibi siler.");
    if (!(await deleteGroup(ctx, group._id))) await ctx.scheduler.runAfter(0, internal.groups.purgeGroup, { groupId: group._id });
    return null;
  },
});

// Called when a writing is deleted: it leaves every group it was shared with.
export async function dropBookFromGroups(ctx: MutationCtx, bookId: Id<"books">, batch: number) {
  const shares = await ctx.db.query("groupBooks").withIndex("by_book", (q) => q.eq("bookId", bookId)).take(batch);
  for (const share of shares) await ctx.db.delete(share._id);
  return shares.length === batch;
}

// Called when an account is deleted: the groups it owns go, and it leaves
// the others. False while some of that is still left to sweep. (Its writings
// leave their groups with the writings themselves.)
export async function dropGroupsOf(ctx: MutationCtx, userId: Id<"users">) {
  let more = false;
  const owned = await ctx.db.query("readingGroups").withIndex("by_owner", (q) => q.eq("ownerId", userId)).take(MAX_OWNED);
  for (const group of owned) more = !(await deleteGroup(ctx, group._id)) || more;
  const seats = await ctx.db.query("groupMembers").withIndex("by_user", (q) => q.eq("userId", userId)).take(BATCH);
  for (const seat of seats) await ctx.db.delete(seat._id);
  return more || seats.length === BATCH;
}

// ---------- invitations ----------

// Invites someone by username. Nothing is granted until they accept; asking
// again while the invitation stands changes nothing and rings nobody twice.
export const invite = mutation({
  args: { groupId: v.id("readingGroups"), username: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const group = await ctx.db.get(args.groupId);
    if (!group || group.ownerId !== userId) throw new Error("Üyeleri yalnızca grubun sahibi davet eder.");
    if (!(await rateLimiter.limit(ctx, "groupInvite", { key: userId })).ok) {
      throw new Error("Çok fazla davet gönderdin, birazdan tekrar dene.");
    }
    const name = args.username.trim().replace(/^@/u, "");
    if (!name) throw new Error("Bir kullanıcı adı yaz.");
    const inviteeId = (await ctx.runQuery(components.authUsername.public.getUserIdByUsername, {
      username: name,
    })) as Id<"users"> | null;
    if (inviteeId === null) throw new Error("Bu kullanıcı adıyla kimse yok.");
    if (inviteeId === userId) throw new Error("Sen zaten bu grubun sahibisin.");
    const now = Date.now();
    const seats = await seatsOf(ctx, group._id);
    // Lapsed invitations make way, for this person or for a new one.
    for (const seat of seats.filter((s) => !isLive(s, now))) await ctx.db.delete(seat._id);
    const live = seats.filter((s) => isLive(s, now));
    if (live.some((s) => s.userId === inviteeId)) return null;
    if (live.length >= MAX_MEMBERS) throw new Error("Bir grupta en fazla 12 kişi olabilir.");
    // Inviting the same person over and over (after declines) is pestering.
    if (!(await rateLimiter.limit(ctx, "groupReinvite", { key: `${userId}:${inviteeId}` })).ok) {
      throw new Error("Bu kişiyi çok sık davet ettin, daha sonra tekrar dene.");
    }
    await ctx.db.insert("groupMembers", { groupId: group._id, userId: inviteeId, addedAt: now, status: "pending" });
    await notify(ctx, { userId: inviteeId, kind: "groupInvite", actorId: userId, groupId: group._id });
    return null;
  },
});

// Invitations waiting for the viewer, newest first.
export const invitations = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const now = Date.now();
    const seats = (
      await ctx.db
        .query("groupMembers")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .order("desc")
        .take(100)
    ).filter((seat) => seat.status === "pending" && isLive(seat, now));
    const out = [];
    for (const seat of seats) {
      const group = await ctx.db.get(seat.groupId);
      if (!group) continue;
      out.push({
        groupId: group._id,
        name: group.name,
        description: group.description ?? null,
        ownerName: await usernameOf(ctx, group.ownerId),
        invitedAt: seat.addedAt,
        expiresAt: seat.addedAt + INVITE_MS,
      });
    }
    return out;
  },
});

export const accept = mutation({
  args: { groupId: v.id("readingGroups") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const group = await ctx.db.get(args.groupId);
    const seat = await seatOf(ctx, args.groupId, userId);
    if (!group || !seat || seat.status !== "pending") throw new Error("Bu davet artık geçerli değil.");
    if (!isLive(seat, Date.now())) throw new Error("Bu davetin süresi dolmuş.");
    if ((await joinedCount(ctx, userId)) >= MAX_JOINED) throw new Error("En fazla 20 grupta olabilirsin.");
    await ctx.db.patch(seat._id, { status: "accepted" });
    await dropGroupInviteNotes(ctx, userId, group._id);
    await notify(ctx, { userId: group.ownerId, kind: "groupJoined", actorId: userId, groupId: group._id });
    return null;
  },
});

export const decline = mutation({
  args: { groupId: v.id("readingGroups") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const seat = await seatOf(ctx, args.groupId, userId);
    if (!seat || seat.status !== "pending") throw new Error("Bu davet artık geçerli değil.");
    await ctx.db.delete(seat._id);
    await dropGroupInviteNotes(ctx, userId, args.groupId);
    return null;
  },
});

// The owner takes a member out or cancels an invitation; anyone may take
// themselves out (leave). The owner can't leave: they delete the group. What
// the member shared goes with them, and so does their access to the rest.
export const removeMember = mutation({
  args: { groupId: v.id("readingGroups"), userId: v.id("users") },
  handler: async (ctx, args) => {
    const viewerId = await requireUserId(ctx);
    const group = await ctx.db.get(args.groupId);
    if (!group) throw new Error("Grup bulunamadı.");
    if (group.ownerId !== viewerId && args.userId !== viewerId) {
      throw new Error("Üyeleri yalnızca grubun sahibi çıkarır.");
    }
    if (args.userId === group.ownerId) throw new Error("Grubun sahibi gruptan ayrılamaz; grubu silebilirsin.");
    const seat = await seatOf(ctx, group._id, args.userId);
    if (!seat) return null;
    await ctx.db.delete(seat._id);
    const shares = await ctx.db.query("groupBooks").withIndex("by_group", (q) => q.eq("groupId", group._id)).take(MAX_BOOKS);
    for (const share of shares) if (share.sharedBy === args.userId) await ctx.db.delete(share._id);
    // The group's bell entries for the one who is out.
    const notes = await ctx.db.query("notifications").withIndex("by_group", (q) => q.eq("groupId", group._id)).take(BATCH);
    for (const note of notes) if (note.userId === args.userId) await ctx.db.delete(note._id);
    return null;
  },
});

// ---------- sharing writings ----------

// Shares one of the viewer's own writings with a group they sit in. Everyone
// else in the group hears of it; asking again changes nothing.
export const share = mutation({
  args: { groupId: v.id("readingGroups"), bookId: v.id("books"), note: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const group = await groupFor(ctx, args.groupId, userId);
    if (!group) throw new Error("Yazı paylaşmak için grubun üyesi olmalısın.");
    const book = await ctx.db.get(args.bookId);
    if (!book || book.ownerId !== userId || book.trashedAt !== undefined) throw new Error("Yalnızca kendi yazını paylaşabilirsin.");
    const note = args.note?.trim() || undefined;
    if (note && note.length > MAX_NOTE) throw new Error("Paylaşım notu en fazla 200 karakter olabilir.");
    const existing = await ctx.db
      .query("groupBooks")
      .withIndex("by_group_and_book", (q) => q.eq("groupId", group._id).eq("bookId", book._id))
      .unique();
    if (existing) return null;
    if (!(await rateLimiter.limit(ctx, "groupShare", { key: userId })).ok) {
      throw new Error("Çok fazla yazı paylaştın, birazdan tekrar dene.");
    }
    const seats = (await seatsOf(ctx, group._id)).filter((seat) => seat.status === "accepted");
    if (seats.length < 2) throw new Error("Yazı paylaşmak için grupta en az iki kişi olmalı.");
    const shared = await ctx.db.query("groupBooks").withIndex("by_group", (q) => q.eq("groupId", group._id)).take(MAX_BOOKS);
    if (shared.length >= MAX_BOOKS) throw new Error("Bir grupta en fazla 60 yazı paylaşılabilir.");
    await ctx.db.insert("groupBooks", { groupId: group._id, bookId: book._id, sharedBy: userId, note, sharedAt: Date.now() });
    for (const seat of seats) {
      await notify(ctx, { userId: seat.userId, kind: "groupBook", actorId: userId, groupId: group._id, bookId: book._id });
    }
    return null;
  },
});

// Takes a writing back out of a group: its owner's call, or the group
// owner's. Members stop reading it at once.
export const unshare = mutation({
  args: { groupId: v.id("readingGroups"), bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const group = await ctx.db.get(args.groupId);
    const row = await ctx.db
      .query("groupBooks")
      .withIndex("by_group_and_book", (q) => q.eq("groupId", args.groupId).eq("bookId", args.bookId))
      .unique();
    if (!group || !row) return null;
    if (row.sharedBy !== userId && group.ownerId !== userId) {
      throw new Error("Paylaşımı yalnızca yazının sahibi ya da grubun sahibi kaldırır.");
    }
    await ctx.db.delete(row._id);
    return null;
  },
});

// ---------- what the pages show ----------

// The groups the viewer sits in.
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const seats = (
      await ctx.db
        .query("groupMembers")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .order("desc")
        .take(MAX_JOINED + MAX_OWNED)
    ).filter((seat) => seat.status === "accepted");
    const out = [];
    for (const seat of seats) {
      const group = await ctx.db.get(seat.groupId);
      if (!group) continue;
      const people = (await seatsOf(ctx, group._id)).filter((s) => s.status === "accepted");
      const books = await ctx.db.query("groupBooks").withIndex("by_group", (q) => q.eq("groupId", group._id)).take(MAX_BOOKS);
      out.push({
        _id: group._id,
        name: group.name,
        description: group.description ?? null,
        ownerName: await usernameOf(ctx, group.ownerId),
        isOwner: group.ownerId === userId,
        memberCount: people.length,
        bookCount: books.length,
        createdAt: group.createdAt,
      });
    }
    return out;
  },
});

// A group as its members see it: who is in (the owner also sees who is
// merely invited) and what is shared, with — on a writing of the viewer's own
// — how many spelling suggestions wait for them.
export const get = query({
  args: { groupId: v.id("readingGroups") },
  handler: async (ctx, args) => {
    const viewerId = await optionalUserId(ctx);
    const group = await groupFor(ctx, args.groupId, viewerId);
    if (!group || viewerId === null) return null;
    const isOwner = group.ownerId === viewerId;
    const now = Date.now();
    const seats = (await seatsOf(ctx, group._id)).filter((seat) => isLive(seat, now) && (isOwner || seat.status === "accepted"));
    const members = await Promise.all(
      seats
        .sort((a, b) => a.addedAt - b.addedAt)
        .map(async (seat) => ({
          userId: seat.userId,
          username: await usernameOf(ctx, seat.userId),
          owner: seat.userId === group.ownerId,
          pending: seat.status === "pending",
          expiresAt: seat.status === "pending" ? seat.addedAt + INVITE_MS : null,
        })),
    );
    const shares = await ctx.db.query("groupBooks").withIndex("by_group", (q) => q.eq("groupId", group._id)).order("desc").take(MAX_BOOKS);
    const books = [];
    const names = new Map<Id<"users">, string | null>();
    for (const share of shares) {
      const book = await ctx.db.get(share.bookId);
      if (!book || book.trashedAt !== undefined) continue;
      if (!names.has(share.sharedBy)) names.set(share.sharedBy, await usernameOf(ctx, share.sharedBy));
      const mine = share.sharedBy === viewerId;
      let openSuggestions: number | null = null;
      if (mine) {
        const open = await ctx.db
          .query("notes")
          .withIndex("by_book_and_resolved", (q) => q.eq("bookId", book._id).eq("resolved", false))
          .take(200);
        openSuggestions = open.filter((note) => note.suggestion !== undefined && !note.resolved).length;
      }
      books.push({
        bookId: book._id,
        title: book.title,
        kind: book.kind ?? "book",
        ...contentMarks(book),
        sharedBy: share.sharedBy,
        sharedByName: names.get(share.sharedBy) ?? null,
        note: share.note ?? null,
        sharedAt: share.sharedAt,
        mine,
        openSuggestions,
      });
    }
    return {
      _id: group._id,
      name: group.name,
      description: group.description ?? null,
      isOwner,
      createdAt: group.createdAt,
      members,
      books,
      acceptedCount: members.filter((m) => !m.pending).length,
      maxMembers: MAX_MEMBERS,
    };
  },
});

// For a writing's own settings: the groups its owner sits in, and whether
// it is shared with each. Null for everyone else.
export const forBook = query({
  args: { bookId: v.id("books") },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    const book = await ctx.db.get(args.bookId);
    if (userId === null || !book || book.ownerId !== userId) return null;
    const seats = (
      await ctx.db
        .query("groupMembers")
        .withIndex("by_user", (q) => q.eq("userId", userId))
        .take(MAX_JOINED + MAX_OWNED)
    ).filter((seat) => seat.status === "accepted");
    const out = [];
    for (const seat of seats) {
      const group = await ctx.db.get(seat.groupId);
      if (!group) continue;
      const row = await ctx.db
        .query("groupBooks")
        .withIndex("by_group_and_book", (q) => q.eq("groupId", group._id).eq("bookId", book._id))
        .unique();
      out.push({ groupId: group._id, name: group.name, shared: row !== null, note: row?.note ?? null });
    }
    return out;
  },
});
