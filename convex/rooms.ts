import { mutation, query, type MutationCtx, type QueryCtx } from "./lib/functions";
import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { requireUserId } from "./users";
import { optionalUserId } from "./access";
import { rateLimiter } from "./rateLimit";
import { ROOM_MESSAGE_MAX, isRoomEmoji, messageLength } from "./roomChat";

// A "write together" room: up to 5 people in one shared, silent writing
// session. Nobody sees anybody else's words — only how much they've
// written since they joined, as a bar and a word count.

const MAX_MEMBERS = 5;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I, easy to read aloud
const CODE_LENGTH = 6;
const CODE_ATTEMPTS = 8;
const PASSWORD_MAX_LENGTH = 40;
const SALT_BYTES = 16;
const PBKDF2_ITERATIONS = 50_000;
// Chat: how many messages a room keeps, and how many the panel gets.
const MESSAGES_KEPT = 100;
const MESSAGES_SHOWN = 50;
// A table where nobody has written for this long is closed (crons.ts).
export const IDLE_ROOM_MS = 24 * 60 * 60 * 1000;
const ROOMS_PER_SWEEP = 50;

function randomHex(length: number) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function randomCode() {
  // 32 characters, so the low 5 bits of a random byte pick one with no bias.
  const bytes = new Uint8Array(CODE_LENGTH);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_CHARS[b & 31]).join("");
}

const toHex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");

// Salted and slow: PBKDF2-SHA-256 over the password with the room's own salt.
async function hashPassword(password: string, salt: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const saltBytes = Uint8Array.from(salt.match(/../g) ?? [], (h) => parseInt(h, 16));
  return toHex(await crypto.subtle.deriveBits({ name: "PBKDF2", salt: saltBytes, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" }, key, 256));
}

// Rooms made before salting hold a bare SHA-256 and have no salt.
async function legacyHash(password: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(password)));
}

// Same time whatever the first differing character is.
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// null when the room is open to this writer, else the message to show. A
// wrong password is returned, not thrown: a thrown error would roll back the
// write that counts the guess against the limit. Each writer gets a few
// wrong guesses per room, then must wait.
async function checkPassword(ctx: MutationCtx, room: Doc<"writingRooms">, userId: Id<"users">, password?: string): Promise<string | null> {
  if (!room.passwordHash) return null;
  if (!password) return "Oda şifresi yanlış.";
  const key = `${room._id}:${userId}`;
  if (!(await rateLimiter.check(ctx, "roomPassword", { key })).ok) {
    return "Çok fazla yanlış deneme yaptın; birkaç dakika sonra tekrar dene.";
  }
  const salt = room.passwordSalt;
  const right = salt !== undefined
    ? sameText(await hashPassword(password, salt), room.passwordHash)
    : sameText(await legacyHash(password), room.passwordHash);
  if (!right) {
    await rateLimiter.limit(ctx, "roomPassword", { key });
    return "Oda şifresi yanlış.";
  }
  if (salt === undefined) {
    // An old unsalted room is upgraded now that its password is at hand.
    const fresh = randomHex(SALT_BYTES);
    await ctx.db.patch(room._id, { passwordSalt: fresh, passwordHash: await hashPassword(password, fresh) });
  }
  return null;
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

// A room goes with everything said in it (at most MESSAGES_KEPT rows).
export async function deleteRoom(ctx: MutationCtx, roomId: Id<"writingRooms">) {
  for await (const message of ctx.db.query("roomMessages").withIndex("by_room_and_time", (q) => q.eq("roomId", roomId))) {
    await ctx.db.delete(message._id);
  }
  await ctx.db.delete(roomId);
}

// Deletes a member's row and, if the room is now empty, the room too.
async function removeMember(ctx: MutationCtx, member: { _id: Id<"roomMembers">; roomId: Id<"writingRooms"> }) {
  await ctx.db.delete(member._id);
  const remaining = await ctx.db
    .query("roomMembers")
    .withIndex("by_room", (q) => q.eq("roomId", member.roomId))
    .take(1);
  if (remaining.length === 0) await deleteRoom(ctx, member.roomId);
}

// Closes the tables nobody has written at for a day, seats and chat with
// them. The writings themselves live in their books and are not touched.
export const sweepIdle = internalMutation({
  args: { cursor: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const page = await ctx.db.query("writingRooms").paginate({ numItems: ROOMS_PER_SWEEP, cursor: args.cursor ?? null });
    const limit = Date.now() - IDLE_ROOM_MS;
    for (const room of page.page) {
      if (room._creationTime > limit) continue;
      const members = await ctx.db
        .query("roomMembers")
        .withIndex("by_room", (q) => q.eq("roomId", room._id))
        .take(MAX_MEMBERS);
      if (members.some((m) => (m.wroteAt ?? m.lastSeenAt) > limit)) continue;
      for (const member of members) await ctx.db.delete(member._id);
      await deleteRoom(ctx, room._id);
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.rooms.sweepIdle, { cursor: page.continueCursor });
    return null;
  },
});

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
    wroteAt: now,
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
  secret?: { hash: string; salt: string },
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
    passwordHash: secret?.hash,
    passwordSalt: secret?.salt,
  });
  await ctx.db.insert("roomMembers", {
    roomId,
    userId,
    joinedAt: now,
    startWords: words,
    words,
    lastSeenAt: now,
    wroteAt: now,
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
    const salt = password ? randomHex(SALT_BYTES) : undefined;
    return await createRoom(
      ctx,
      userId,
      args.words,
      args.visibility ?? "private",
      password && salt ? { hash: await hashPassword(password, salt), salt } : undefined,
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
    const error = await checkPassword(ctx, room, userId, args.password);
    if (error) return { error };
    return { error: null, ...(await enterRoom(ctx, room, userId, args.words)) };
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
    const error = await checkPassword(ctx, room, userId, args.password);
    if (error) return { error };
    return { error: null, ...(await enterRoom(ctx, room, userId, args.words)) };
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
    const now = Date.now();
    // An open editor keeps beating; only a changed count is writing.
    await ctx.db.patch(existing._id, { words: args.words, lastSeenAt: now, ...(args.words !== existing.words && { wroteAt: now }) });
    return null;
  },
});

// Say something to the room the writer is in: a short text, or one of the
// fixed one-tap emoji. The room is the writer's own seat, never an argument,
// so nobody can speak into a room they aren't in.
export const sendMessage = mutation({
  args: { kind: v.union(v.literal("text"), v.literal("emoji")), body: v.string() },
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    const seat = await myMembership(ctx, userId);
    if (!seat) throw new Error("Bir odada değilsin.");
    const body = args.body.trim();
    if (args.kind === "emoji") {
      if (!isRoomEmoji(body)) throw new Error("Bu emoji gönderilemez.");
    } else {
      if (body.length === 0) throw new Error("Mesaj boş olamaz.");
      if (messageLength(body) > ROOM_MESSAGE_MAX) throw new Error("Mesaj en fazla 300 karakter olabilir.");
    }
    if (!(await rateLimiter.limit(ctx, "roomChat", { key: userId })).ok) {
      throw new Error("Çok hızlı gidiyorsun, birazdan tekrar dene.");
    }
    await ctx.db.insert("roomMessages", { roomId: seat.roomId, userId, kind: args.kind, body, createdAt: Date.now() });
    // Keep the newest MESSAGES_KEPT: one went in, so at most one is over.
    const newest = await ctx.db
      .query("roomMessages")
      .withIndex("by_room_and_time", (q) => q.eq("roomId", seat.roomId))
      .order("desc")
      .take(MESSAGES_KEPT + 1);
    if (newest.length > MESSAGES_KEPT) await ctx.db.delete(newest[MESSAGES_KEPT]._id);
    return null;
  },
});

// The latest chat of the room the writer is in, oldest first — nothing for
// anyone who isn't a member.
export const messages = query({
  args: {},
  handler: async (ctx) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    const seat = await myMembership(ctx, userId);
    if (!seat) return [];
    const latest = await ctx.db
      .query("roomMessages")
      .withIndex("by_room_and_time", (q) => q.eq("roomId", seat.roomId))
      .order("desc")
      .take(MESSAGES_SHOWN);
    const names = new Map<Id<"users">, string | null>();
    const photos = new Map<Id<"users">, Id<"_storage"> | null>();
    for (const message of latest) {
      if (names.has(message.userId)) continue;
      const username: string | null = await ctx.runQuery(components.authUsername.public.getUsername, { userId: message.userId });
      names.set(message.userId, username);
      photos.set(message.userId, (await ctx.db.get(message.userId))?.avatarStorageId ?? null);
    }
    return latest.reverse().map((message) => ({
      _id: message._id,
      kind: message.kind,
      body: message.body,
      createdAt: message.createdAt,
      isMe: message.userId === userId,
      userId: message.userId,
      username: names.get(message.userId) ?? null,
      avatarStorageId: photos.get(message.userId) ?? null,
    }));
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
          userId: member.userId,
          username,
          avatarStorageId: (await ctx.db.get(member.userId))?.avatarStorageId ?? null,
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
              userId: member.userId,
              isMe: member.userId === userId,
              username,
              avatarStorageId: (await ctx.db.get(member.userId))?.avatarStorageId ?? null,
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
