import { mutation, query, type MutationCtx, type QueryCtx } from "./lib/functions";
import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { requireUserId } from "./users";
import { optionalUserId } from "./access";
import { dropRecordItems, retitleRecordItems } from "./projectRecords";

// The writer's timeline. Private: only its writer sees and changes it.

const LIMITS = { title: 160, description: 4000, dateLabel: 80, entities: 30, events: 1000 };

const TOO_LONG = { title: "Başlık çok uzun.", description: "Açıklama çok uzun.", dateLabel: "Tarih çok uzun." } as const;

function clean(text: string | undefined, field: keyof typeof TOO_LONG) {
  if (text === undefined) return undefined;
  const trimmed = text.trim();
  if (trimmed.length > LIMITS[field]) throw new Error(TOO_LONG[field]);
  return trimmed.length > 0 ? trimmed : undefined;
}

export function cleanEventTitle(title: string) {
  const value = clean(title, "title");
  if (!value) throw new Error("Olaya bir ad ver.");
  return value;
}

async function ownEvent(ctx: MutationCtx, eventId: Id<"events">) {
  const userId = await requireUserId(ctx);
  const event = await ctx.db.get(eventId);
  if (!event || event.creatorId !== userId) throw new Error("Bunu düzenleyemezsin.");
  return { userId, event };
}

// The book, chapter and world must belong to the writer. A book can only be
// used inside a world after the writer links it there.
async function checkPlace(
  ctx: MutationCtx,
  userId: Id<"users">,
  worldId: Id<"worlds"> | undefined,
  bookId: Id<"books"> | undefined,
  chapterId: Id<"chapters"> | undefined,
) {
  if (worldId !== undefined) {
    const world = await ctx.db.get(worldId);
    if (!world || world.ownerId !== userId) throw new Error("Bu dünyaya bir şey ekleyemezsin.");
  }
  if (bookId !== undefined) {
    const book = await ctx.db.get(bookId);
    if (!book || book.ownerId !== userId) throw new Error("Bu yazıya bir şey ekleyemezsin.");
  }
  if (worldId !== undefined && bookId !== undefined) {
    const link = await ctx.db
      .query("bookWorlds")
      .withIndex("by_world_and_book", (q) => q.eq("worldId", worldId).eq("bookId", bookId))
      .unique();
    if (!link) throw new Error("Bu kitap dünyaya bağlı değil.");
  }
  if (chapterId !== undefined) {
    if (bookId === undefined) throw new Error("Bölüm seçmek için önce kitap seç.");
    const chapter = await ctx.db.get(chapterId);
    if (!chapter || chapter.bookId !== bookId) throw new Error("Bu bölüm o yazıda değil.");
  }
}

async function setEntities(ctx: MutationCtx, userId: Id<"users">, eventId: Id<"events">, entityIds: Id<"entities">[]) {
  const unique = [...new Set(entityIds)];
  if (unique.length > LIMITS.entities) throw new Error("Çok fazla katılımcı.");
  for (const id of unique) {
    const entity = await ctx.db.get(id);
    if (!entity || entity.creatorId !== userId) throw new Error("Yalnızca kendi evrenindeki kayıtları ekleyebilirsin.");
  }
  const existing = await ctx.db
    .query("eventEntities")
    .withIndex("by_event", (q) => q.eq("eventId", eventId))
    .take(LIMITS.entities + 10);
  for (const row of existing) await ctx.db.delete(row._id);
  for (const entityId of unique) await ctx.db.insert("eventEntities", { eventId, entityId });
}

// A year as a whole number, or nothing.
const yearValidator = v.optional(v.union(v.number(), v.null()));
function cleanYear(year: number | null | undefined) {
  if (year === undefined) return undefined;
  if (year === null) return null;
  if (!Number.isFinite(year) || Math.abs(year) > 1e9) throw new Error("Geçersiz yıl.");
  return Math.round(year);
}

async function shape(ctx: QueryCtx, event: Doc<"events">) {
  const rows = await ctx.db
    .query("eventEntities")
    .withIndex("by_event", (q) => q.eq("eventId", event._id))
    .take(LIMITS.entities + 10);
  const entities = (await Promise.all(rows.map((row) => ctx.db.get(row.entityId))))
    .filter((e) => e !== null)
    .map((e) => ({
      _id: e._id,
      kind: e.kind,
      name: e.name,
      birthYear: e.fields.birthYear ?? null,
    }));
  const chapter = event.chapterId ? await ctx.db.get(event.chapterId) : null;
  const book = event.bookId ? await ctx.db.get(event.bookId) : null;
  const world = event.worldId ? await ctx.db.get(event.worldId) : null;
  return {
    _id: event._id,
    title: event.title,
    description: event.description ?? null,
    year: event.year ?? null,
    dateLabel: event.dateLabel ?? null,
    order: event.order,
    worldId: world?._id ?? null,
    worldTitle: world?.title ?? null,
    bookId: book?._id ?? null,
    bookTitle: book?.title ?? null,
    chapterId: chapter?._id ?? null,
    chapterTitle: chapter?.title ?? null,
    entities,
  };
}

export type TimelineEvent = Awaited<ReturnType<typeof shape>>;

function sortEvents<T extends { year: number | null; order: number }>(events: T[]) {
  // Dated events by year; undated ones after them, in their own order.
  return events.sort((a, b) => {
    if (a.year === null && b.year === null) return a.order - b.order;
    if (a.year === null) return 1;
    if (b.year === null) return -1;
    return a.year - b.year || a.order - b.order;
  });
}

export const list = query({
  args: {
    bookId: v.optional(v.id("books")),
    worldId: v.optional(v.id("worlds")),
    entityId: v.optional(v.id("entities")),
  },
  handler: async (ctx, args) => {
    const userId = await optionalUserId(ctx);
    if (userId === null) return [];
    let events: Doc<"events">[];
    if (args.entityId !== undefined) {
      const entity = await ctx.db.get(args.entityId);
      if (!entity || entity.creatorId !== userId) return [];
      const rows = await ctx.db
        .query("eventEntities")
        .withIndex("by_entity", (q) => q.eq("entityId", args.entityId!))
        .take(LIMITS.events);
      events = (await Promise.all(rows.map((row) => ctx.db.get(row.eventId)))).filter(
        (e): e is Doc<"events"> => e !== null && e.creatorId === userId,
      );
      if (args.bookId !== undefined) events = events.filter((event) => event.bookId === args.bookId);
      if (args.worldId !== undefined) events = events.filter((event) => event.worldId === args.worldId);
    } else if (args.worldId !== undefined && args.bookId !== undefined) {
      const world = await ctx.db.get(args.worldId);
      if (!world || world.ownerId !== userId) return [];
      events = await ctx.db
        .query("events")
        .withIndex("by_world_and_book", (q) => q.eq("worldId", args.worldId).eq("bookId", args.bookId))
        .take(LIMITS.events);
      events = events.filter((event) => event.creatorId === userId);
    } else if (args.worldId !== undefined) {
      const world = await ctx.db.get(args.worldId);
      if (!world || world.ownerId !== userId) return [];
      events = await ctx.db.query("events").withIndex("by_world", (q) => q.eq("worldId", args.worldId)).take(LIMITS.events);
      events = events.filter((event) => event.creatorId === userId);
    } else if (args.bookId !== undefined) {
      const book = await ctx.db.get(args.bookId);
      if (!book || book.ownerId !== userId) return [];
      events = await ctx.db.query("events").withIndex("by_book", (q) => q.eq("bookId", args.bookId)).take(LIMITS.events);
      events = events.filter((event) => event.creatorId === userId);
    } else {
      events = await ctx.db.query("events").withIndex("by_creator_and_year", (q) => q.eq("creatorId", userId)).take(LIMITS.events);
    }
    return sortEvents(await Promise.all(events.map((event) => shape(ctx, event))));
  },
});

type NewEvent = {
  title: string;
  description?: string;
  year?: number | null;
  dateLabel?: string;
  worldId?: Id<"worlds">;
  bookId?: Id<"books">;
  chapterId?: Id<"chapters">;
  entityIds?: Id<"entities">[];
};

export async function createEvent(ctx: MutationCtx, userId: Id<"users">, args: NewEvent) {
  const title = cleanEventTitle(args.title);
  await checkPlace(ctx, userId, args.worldId, args.bookId, args.chapterId);
  const eventId = await ctx.db.insert("events", {
    creatorId: userId,
    title,
    description: clean(args.description, "description"),
    year: cleanYear(args.year) ?? undefined,
    dateLabel: clean(args.dateLabel, "dateLabel"),
    worldId: args.worldId,
    bookId: args.bookId,
    chapterId: args.chapterId,
    order: Date.now(),
    createdAt: Date.now(),
  });
  if (args.entityIds) await setEntities(ctx, userId, eventId, args.entityIds);
  return eventId;
}

export const create = mutation({
  args: {
    title: v.string(),
    description: v.optional(v.string()),
    year: yearValidator,
    dateLabel: v.optional(v.string()),
    worldId: v.optional(v.id("worlds")),
    bookId: v.optional(v.id("books")),
    chapterId: v.optional(v.id("chapters")),
    entityIds: v.optional(v.array(v.id("entities"))),
  },
  handler: async (ctx, args) => await createEvent(ctx, await requireUserId(ctx), args),
});

export const update = mutation({
  args: {
    eventId: v.id("events"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    year: yearValidator,
    dateLabel: v.optional(v.string()),
    worldId: v.optional(v.union(v.id("worlds"), v.null())),
    bookId: v.optional(v.union(v.id("books"), v.null())),
    chapterId: v.optional(v.union(v.id("chapters"), v.null())),
    entityIds: v.optional(v.array(v.id("entities"))),
  },
  handler: async (ctx, args) => {
    const { userId, event } = await ownEvent(ctx, args.eventId);
    const patch: Partial<Doc<"events">> = {};
    if (args.title !== undefined) patch.title = cleanEventTitle(args.title);
    if (args.description !== undefined) patch.description = clean(args.description, "description");
    if (args.dateLabel !== undefined) patch.dateLabel = clean(args.dateLabel, "dateLabel");
    const year = cleanYear(args.year);
    if (year !== undefined) patch.year = year ?? undefined;
    const worldId = args.worldId === undefined ? event.worldId : (args.worldId ?? undefined);
    const bookId = args.bookId === undefined ? event.bookId : (args.bookId ?? undefined);
    let chapterId = args.chapterId === undefined ? event.chapterId : (args.chapterId ?? undefined);
    if (bookId !== event.bookId && args.chapterId === undefined) chapterId = undefined;
    await checkPlace(ctx, userId, worldId, bookId, chapterId);
    patch.worldId = worldId;
    patch.bookId = bookId;
    patch.chapterId = chapterId;
    await ctx.db.patch(event._id, patch);
    // A project document follows its event's name, and goes if the event leaves that project.
    if (patch.title !== undefined) await retitleRecordItems(ctx, { eventId: event._id }, patch.title);
    if (bookId !== event.bookId) await dropRecordItems(ctx, { eventId: event._id });
    if (args.entityIds) await setEntities(ctx, userId, event._id, args.entityIds);
    return null;
  },
});

// Moves an event before or after its neighbour in the same year.
export const move = mutation({
  args: { eventId: v.id("events"), direction: v.union(v.literal("up"), v.literal("down")) },
  handler: async (ctx, args) => {
    const { userId, event } = await ownEvent(ctx, args.eventId);
    const sameYear = await ctx.db
      .query("events")
      .withIndex("by_creator_and_year", (q) => q.eq("creatorId", userId).eq("year", event.year))
      .take(LIMITS.events);
    const ordered = sameYear.sort((a, b) => a.order - b.order);
    const i = ordered.findIndex((e) => e._id === event._id);
    const j = args.direction === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= ordered.length) return null;
    // Swap the two places in the sequence, then hand the same order values
    // back out. Events made in the same millisecond share a value, so push
    // any that would tie one step past the one before.
    const slots = ordered.map((e) => e.order);
    [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
    let previous = Number.NEGATIVE_INFINITY;
    for (const [k, e] of ordered.entries()) {
      previous = Math.max(slots[k], previous + 1);
      if (e.order !== previous) await ctx.db.patch(e._id, { order: previous });
    }
    return null;
  },
});

// An event and who took part in it.
export async function deleteEvent(ctx: MutationCtx, event: Doc<"events">) {
  const rows = await ctx.db
    .query("eventEntities")
    .withIndex("by_event", (q) => q.eq("eventId", event._id))
    .take(LIMITS.entities + 10);
  for (const row of rows) await ctx.db.delete(row._id);
  await ctx.db.delete(event._id);
}

export const remove = mutation({
  args: { eventId: v.id("events") },
  handler: async (ctx, args) => {
    const { event } = await ownEvent(ctx, args.eventId);
    await dropRecordItems(ctx, { eventId: event._id });
    await deleteEvent(ctx, event);
    return null;
  },
});
