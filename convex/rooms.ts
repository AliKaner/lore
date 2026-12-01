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

function randomCode() {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  return code;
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

export const create = mutation({
  args: { words: v.number() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const existing = await myMembership(ctx, userId);
    if (existing) await removeMember(ctx, existing);

    let code = randomCode();
    for (let i = 0; i < CODE_ATTEMPTS && (await roomByCode(ctx, code)); i++) code = randomCode();
    if (await roomByCode(ctx, code)) throw new Error("Oda açılamadı, tekrar dener misin?");

    const now = Date.now();
    const roomId = await ctx.db.insert("writingRooms", { code, ownerId: userId, createdAt: now });
    await ctx.db.insert("roomMembers", {
      roomId,
      userId,
      joinedAt: now,
      startWords: args.words,
      words: args.words,
      lastSeenAt: now,
    });
    return { roomId, code };
  },
});

export const join = mutation({
  args: { code: v.string(), words: v.number() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const code = args.code.trim().toLocaleUpperCase("en-US");
    const room = await roomByCode(ctx, code);
    if (!room) throw new Error("Böyle bir oda yok.");

    const existing = await myMembership(ctx, userId);
    const now = Date.now();
    if (existing && existing.roomId === room._id) {
      await ctx.db.patch(existing._id, { words: args.words, lastSeenAt: now });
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
      startWords: args.words,
      words: args.words,
      lastSeenAt: now,
    });
    return { roomId: room._id, code: room.code };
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
    return { code: room.code, members: shaped };
  },
});
