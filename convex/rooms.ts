import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { requireUserId } from "./users";
import { optionalUserId } from "./access";

// A "write together" room: up to 5 people in one shared, silent writing
// session. Nobody sees anybody else's words — only how much they've
// written since they joined, as a bar and a word count.

const MAX_MEMBERS = 5;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I, easy to read aloud
const CODE_LENGTH = 6;
const CODE_ATTEMPTS = 8;
const PASSWORD_MAX_LENGTH = 40;

function randomCode() {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
}

async function hashPassword(password: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function checkPassword(room: { passwordHash?: string }, password?: string) {
  if (!room.passwordHash) return;
  if (!password || (await hashPassword(password)) !== room.passwordHash) {
    throw new Error("Oda şifresi yanlış.");
  }
}

async function roomByCode(ctx: QueryCtx | MutationCtx, code: string) {
  return await ctx.db
    .query("writingRooms")
    .withIndex("by_code", (q) => q.eq("code", code))
    .unique();
}

async function myMembership(ctx: QueryCtx | MutationCtx, userId: Id<"users">) {
  return await ctx.db
    .query("roomMembers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .unique();
}

// Deletes a member's row and, if the room is now empty, the room too.
async function removeMember(ctx: MutationCtx, member: { _id: Id<"roomMembers">; roomId: Id<"writingRooms"> }) {
  await ctx.db.delete(member._id);
  const remaining = await ctx.db
    .query("roomMembers")
    .withIndex("by_room", (q) => q.eq("roomId", member.roomId))
    .take(1);
  if (remaining.length === 0) await ctx.db.delete(member.roomId);
}

// Shared by join-by-code and join-from-the-public-list: swap out any
// membership the writer already has, enforce the room's capacity, and seat
// them.
async function enterRoom(
  ctx: MutationCtx,
  room: { _id: Id<"writingRooms">; code: string },
  userId: Id<"users">,
  words: number,
) {
  const existing = await myMembership(ctx, userId);
  const now = Date.now();
  if (existing && existing.roomId === room._id) {
    await ctx.db.patch(existing._id, { words, lastSeenAt: now });
    return { roomId: room._id, code: room.code };
  }

  const members = await ctx.db
    .query("roomMembers")
    .withIndex("by_room", (q) => q.eq("roomId", room._id))
    .take(MAX_MEMBERS);
  if (members.length >= MAX_MEMBERS) throw new Error("Oda dolu; en fazla 5 kişi yazabilir.");

  if (existing) await removeMember(ctx, existing);
  await ctx.db.insert("roomMembers", {
    roomId: room._id,
    userId,
    joinedAt: now,
    startWords: words,
    words,
    lastSeenAt: now,
  });
  return { roomId: room._id, code: room.code };
}

// Shared by create and the random-join fallback: a fresh room, with the
// caller seated as its first (and so far only) member.
async function createRoom(
  ctx: MutationCtx,
  userId: Id<"users">,
  words: number,
  visibility: "private" | "public",
  passwordHash?: string,
) {
  const existing = await myMembership(ctx, userId);
  if (existing) await removeMember(ctx, existing);

  let code = randomCode();
  for (let i = 0; i < CODE_ATTEMPTS && (await roomByCode(ctx, code)); i++) code = randomCode();
  if (await roomByCode(ctx, code)) throw new Error("Oda açılamadı, tekrar dener misin?");

  const now = Date.now();
  const roomId = await ctx.db.insert("writingRooms", {
    code,
    ownerId: userId,
    createdAt: now,
    visibility,
    passwordHash,
  });
  await ctx.db.insert("roomMembers", {
    roomId,
    userId,
    joinedAt: now,
    startWords: words,
    words,
    lastSeenAt: now,
  });
  return { roomId, code };
}

export const create = mutation({
  args: {
    words: v.number(),
    visibility: v.optional(v.union(v.literal("private"), v.literal("public"))),
    password: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const password = args.password?.trim();
    if (password && password.length > PASSWORD_MAX_LENGTH) {
      throw new Error("Oda şifresi çok uzun.");
    }
    return await createRoom(
      ctx,
      userId,
      args.words,
      args.visibility ?? "private",
      password ? await hashPassword(password) : undefined,
    );
  },
});

export const join = mutation({
  args: { code: v.string(), words: v.number(), password: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const code = args.code.trim().toLocaleUpperCase("en-US");
    const room = await roomByCode(ctx, code);
    if (!room) throw new Error("Böyle bir oda yok.");
    await checkPassword(room, args.password);
    return await enterRoom(ctx, room, userId, args.words);
  },
});

// Joining a room found on the public list: by id, not code, and only when
// it's actually still public (an owner could flip it private after it was
// listed).
export const joinPublic = mutation({
  args: { roomId: v.id("writingRooms"), words: v.number(), password: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const room = await ctx.db.get(args.roomId);
    if (!room || room.visibility !== "public") throw new Error("Böyle bir oda yok.");
    await checkPassword(room, args.password);
    return await enterRoom(ctx, room, userId, args.words);
  },
});

// The quick way in: sit at a random open, password-less public table. If
// every one of them is full (or none exist yet), opens a fresh public
// room instead, so this always seats the writer somewhere.
export const joinRandomPublic = mutation({
  args: { words: v.number() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const rooms = await ctx.db
      .query("writingRooms")
      .withIndex("by_visibility", (q) => q.eq("visibility", "public"))
      .take(30);
    const open: (typeof rooms)[number][] = [];
    for (const room of rooms) {
      if (room.passwordHash) continue;
      const members = await ctx.db
        .query("roomMembers")
        .withIndex("by_room", (q) => q.eq("roomId", room._id))
        .take(MAX_MEMBERS);
      if (members.length < MAX_MEMBERS) open.push(room);
    }
    if (open.length > 0) {
      const room = open[Math.floor(Math.random() * open.length)];
      return await enterRoom(ctx, room, userId, args.words);
    }
    return await createRoom(ctx, userId, args.words, "public");
  },
});

export const leave = mutation({
  args: {},
  handler: async (ctx) => {
    const userId = await requireUserId(ctx);
    const existing = await myMembership(ctx, userId);
    if (existing) await removeMember(ctx, existing);
    return null;
  },
});

// Called every few seconds from the editor while the writer is in a room;
// a quiet no-op once they've left it.
export const heartbeat = mutation({
  args: { words: v.number() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const existing = await myMembership(ctx, userId);
    if (!existing) return null;
    await ctx.db.patch(existing._id, { words: args.words, lastSeenAt: Date.now() });
    return null;
  },
});

// The room the signed-in writer is in, with everyone's progress — never
// their actual text. "Online" is for the caller to decide from
// lastSeenAt against its own clock, not a wall-clock read here.
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return null;
    const existing = await myMembership(ctx, userId);
    if (!existing) return null;
    const room = await ctx.db.get(existing.roomId);
    if (!room) return null;
    const members = await ctx.db
      .query("roomMembers")
      .withIndex("by_room", (q) => q.eq("roomId", room._id))
      .take(MAX_MEMBERS);
    const shaped = await Promise.all(
      members.map(async (member) => {
        const username: string | null = await ctx.runQuery(components.authUsername.public.getUsername, {
          userId: member.userId,
        });
        return {
          isMe: member.userId === userId,
          username,
          words: member.words,
          startWords: member.startWords,
          lastSeenAt: member.lastSeenAt,
        };
      }),
    );
    return {
      code: room.code,
      visibility: room.visibility ?? "private",
      hasPassword: !!room.passwordHash,
      isOwner: room.ownerId === userId,
      members: shaped,
    };
  },
});

// Public rooms, for the "who's writing right now" page: open desks anyone
// can sit at, found without a code. Never exposes the password itself,
// only whether one is needed to join.
export const publicRooms = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    const rooms = await ctx.db
      .query("writingRooms")
      .withIndex("by_visibility", (q) => q.eq("visibility", "public"))
      .order("desc")
      .take(30);
    return await Promise.all(
      rooms.map(async (room) => {
        const members = await ctx.db
          .query("roomMembers")
          .withIndex("by_room", (q) => q.eq("roomId", room._id))
          .take(MAX_MEMBERS);
        const shaped = await Promise.all(
          members.map(async (member) => {
            const username: string | null = await ctx.runQuery(components.authUsername.public.getUsername, {
              userId: member.userId,
            });
            return {
              isMe: member.userId === userId,
              username,
              words: member.words,
              startWords: member.startWords,
              lastSeenAt: member.lastSeenAt,
            };
          }),
        );
        return { roomId: room._id, hasPassword: !!room.passwordHash, members: shaped };
      }),
    );
  },
});
