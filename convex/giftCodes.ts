import { internalMutation, internalQuery, mutation } from "./lib/functions";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { requireUserId } from "./users";
import { rateLimiter } from "./rateLimit";
import { membershipOf } from "./plus";

// Booktions Plus as a gift: a code someone types in (on the Plus page, or the
// landing page, which sends them there) and Plus opens for as long as the
// code says. Codes are made from the command line:
//
//   npx convex run giftCodes:create '{"days":90,"uses":1,"note":"for Ayşe"}'
//   npx convex run giftCodes:list
//   npx convex run giftCodes:disable '{"code":"BOOK-XXXX-XXXX"}'

const DAY_MS = 86_400_000;
// No 0/O or 1/I/L: a code read aloud or off a screenshot stays unambiguous.
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const BODY_LENGTH = 8;
const PREFIX = "BOOK";

// "book-7k2m qx9p" → "BOOK7K2MQX9P".
export function normalizeCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/gu, "");
}

// "BOOK7K2MQX9P" → "BOOK-7K2M-QX9P".
export function formatCode(code: string): string {
  return `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`;
}

function randomCode(): string {
  const bytes = new Uint8Array(BODY_LENGTH);
  crypto.getRandomValues(bytes);
  let body = "";
  // 256 is not a multiple of 31: bytes past the last whole multiple are
  // skipped so no letter is likelier than another.
  const usable = 256 - (256 % ALPHABET.length);
  for (const byte of bytes) body += byte < usable ? ALPHABET[byte % ALPHABET.length] : "";
  return body.length === BODY_LENGTH ? PREFIX + body : randomCode();
}

export type RedeemFailure = "invalid" | "expired" | "used" | "again" | "paying" | "forever" | "slow";

export const redeem = mutation({
  args: { code: v.string() },
  returns: v.union(
    v.object({ ok: v.literal(true), until: v.union(v.number(), v.null()) }),
    v.object({
      ok: v.literal(false),
      reason: v.union(
        v.literal("invalid"),
        v.literal("expired"),
        v.literal("used"),
        v.literal("again"),
        v.literal("paying"),
        v.literal("forever"),
        v.literal("slow"),
      ),
    }),
  ),
  // A wrong code is returned, not thrown: a thrown error would roll back the
  // write that counts the guess against the limit.
  handler: async (ctx, args) => {
    const userId = await requireUserId(ctx);
    if (!(await rateLimiter.check(ctx, "giftCodeGuess", { key: userId })).ok) return { ok: false as const, reason: "slow" as const };
    const code = normalizeCode(args.code);
    const row = code.length >= 8 ? await ctx.db.query("giftCodes").withIndex("by_code", (q) => q.eq("code", code)).unique() : null;
    if (row === null || row.disabledAt !== undefined) {
      await rateLimiter.limit(ctx, "giftCodeGuess", { key: userId });
      return { ok: false as const, reason: "invalid" as const };
    }
    const now = Date.now();
    if (row.validUntil !== undefined && now > row.validUntil) return { ok: false as const, reason: "expired" as const };
    const mine = await ctx.db
      .query("giftRedemptions")
      .withIndex("by_code_and_user", (q) => q.eq("codeId", row._id).eq("userId", userId))
      .first();
    if (mine) return { ok: false as const, reason: "again" as const };
    if (row.uses >= row.maxUses) return { ok: false as const, reason: "used" as const };

    const existing = await membershipOf(ctx, userId);
    const gift = existing?.status === "granted" && existing.provider === "admin";
    // Someone paying by card already has what a gift gives; Plus without an
    // end already has more than any gift.
    if (existing && !gift && ["active", "trialing", "past_due"].includes(existing.status)) return { ok: false as const, reason: "paying" as const };
    if (gift && existing.currentPeriodEnd === undefined) return { ok: false as const, reason: "forever" as const };

    // A gift while a gift is running adds to it.
    const from = gift && existing.currentPeriodEnd !== undefined && existing.currentPeriodEnd > now ? existing.currentPeriodEnd : now;
    const end = row.days === undefined ? undefined : from + row.days * DAY_MS;
    const fields = { status: "granted" as const, provider: "admin" as const, currentPeriodEnd: end, cancelAtPeriodEnd: false, updatedAt: now };
    if (existing) await ctx.db.patch(existing._id, fields);
    else await ctx.db.insert("memberships", { userId, createdAt: now, ...fields });
    if (end !== undefined) await ctx.scheduler.runAt(end, internal.plus.expireGrant, { userId, end });
    await ctx.db.insert("giftRedemptions", { codeId: row._id, userId, redeemedAt: now });
    await ctx.db.patch(row._id, { uses: row.uses + 1 });
    return { ok: true as const, until: end ?? null };
  },
});

// New code(s): `days` of Plus each (leave out for Plus with no end), `uses`
// people may use it, `validDays` how long the code itself can be redeemed.
export const create = internalMutation({
  args: {
    days: v.optional(v.number()),
    uses: v.optional(v.number()),
    validDays: v.optional(v.number()),
    note: v.optional(v.string()),
    count: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const days = args.days;
    if (days !== undefined && !(days > 0 && Number.isFinite(days))) throw new ConvexError("days must be a positive number");
    const uses = args.uses ?? 1;
    if (!Number.isInteger(uses) || uses < 1) throw new ConvexError("uses must be a whole number, 1 or more");
    const count = args.count ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > 100) throw new ConvexError("count must be 1 to 100");
    const now = Date.now();
    const made: string[] = [];
    for (let i = 0; i < count; i++) {
      let code = randomCode();
      while (await ctx.db.query("giftCodes").withIndex("by_code", (q) => q.eq("code", code)).first()) code = randomCode();
      await ctx.db.insert("giftCodes", {
        code,
        days,
        maxUses: uses,
        uses: 0,
        note: args.note,
        validUntil: args.validDays ? now + args.validDays * DAY_MS : undefined,
        createdAt: now,
      });
      made.push(formatCode(code));
    }
    return made;
  },
});

export const list = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("giftCodes").order("desc").take(200);
    return rows.map((row) => ({
      code: formatCode(row.code),
      days: row.days ?? "no end",
      used: `${row.uses}/${row.maxUses}`,
      note: row.note ?? "",
      validUntil: row.validUntil ? new Date(row.validUntil).toISOString().slice(0, 10) : "",
      disabled: row.disabledAt !== undefined,
    }));
  },
});

// Stops a code from being redeemed; Plus already given stays.
export const disable = internalMutation({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const code = normalizeCode(args.code);
    const row = await ctx.db.query("giftCodes").withIndex("by_code", (q) => q.eq("code", code)).unique();
    if (!row) return { done: false };
    await ctx.db.patch(row._id, { disabledAt: Date.now() });
    return { done: true };
  },
});
