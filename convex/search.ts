import { query } from "./lib/functions";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { optionalUserId } from "./access";
import type { EntityKind } from "./entityKinds";
import type { WritingKind } from "./writingKinds";

// One search over everything a person can reach: other writers, writings
// (public ones and their own), and, for the signed-in writer, their own
// worlds and the characters, places and things in them.

export const MIN_QUERY = 2;
const MAX_QUERY = 80;
const DEFAULT_LIMIT = 5;
const MAX_LIMIT = 20;

export type SearchResults = {
  users: { _id: Id<"users">; username: string; avatarStorageId: Id<"_storage"> | null }[];
  books: {
    _id: Id<"books">;
    title: string;
    kind: WritingKind;
    visibility: "public" | "private";
    mine: boolean;
    author: string | null;
  }[];
  worlds: { _id: Id<"worlds">; title: string }[];
  entities: { _id: Id<"entities">; name: string; kind: EntityKind }[];
};

const empty: SearchResults = { users: [], books: [], worlds: [], entities: [] };

export const all = query({
  args: { text: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args): Promise<SearchResults> => {
    // "@ada" finds ada.
    const text = args.text.trim().replace(/^@+/, "").slice(0, MAX_QUERY);
    if (text.length < MIN_QUERY) return empty;
    const limit = Math.min(Math.max(Math.floor(args.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
    const viewerId = await optionalUserId(ctx);

    const userRows = await ctx.db
      .query("users")
      .withSearchIndex("search_username", (q) => q.search("username", text))
      .take(limit * 2);
    const users = userRows
      .filter((user) => user.deletedAt === undefined && user.classicAuthor === undefined && user.username !== undefined)
      .slice(0, limit)
      .map((user) => ({ _id: user._id, username: user.username as string, avatarStorageId: user.avatarStorageId ?? null }));

    // Their own writings first (private ones too), then everyone's public ones.
    const own = viewerId
      ? await ctx.db
          .query("books")
          .withSearchIndex("search_title", (q) => q.search("title", text).eq("ownerId", viewerId))
          .take(limit * 2)
      : [];
    const open = await ctx.db
      .query("books")
      .withSearchIndex("search_title", (q) => q.search("title", text).eq("visibility", "public"))
      .take(limit * 2);
    const seen = new Set<Id<"books">>();
    const bookRows = [...own, ...open]
      .filter((book) => book.trashedAt === undefined && !seen.has(book._id) && seen.add(book._id))
      .slice(0, limit);
    const authors = new Map<Id<"users">, string | null>();
    for (const book of bookRows) {
      if (authors.has(book.ownerId)) continue;
      const name: string | null = await ctx.runQuery(components.authUsername.public.getUsername, { userId: book.ownerId });
      authors.set(book.ownerId, name);
    }
    const books = bookRows.map((book) => ({
      _id: book._id,
      title: book.title,
      kind: book.kind ?? "book",
      visibility: book.visibility,
      mine: book.ownerId === viewerId,
      author: authors.get(book.ownerId) ?? null,
    }));

    if (viewerId === null) return { ...empty, users, books };

    // A writing's own world carries its name; the writing already shows up above.
    const worldRows = await ctx.db
      .query("worlds")
      .withSearchIndex("search_title", (q) => q.search("title", text).eq("ownerId", viewerId))
      .take(limit * 2);
    const worlds = worldRows
      .filter((world) => world.autoForBookId === undefined)
      .slice(0, limit)
      .map((world) => ({ _id: world._id, title: world.title }));

    const entityRows = await ctx.db
      .query("entities")
      .withSearchIndex("search_name", (q) => q.search("name", text).eq("creatorId", viewerId))
      .take(limit);
    const entities = entityRows.map((entity) => ({ _id: entity._id, name: entity.name, kind: entity.kind }));

    return { users, books, worlds, entities };
  },
});
