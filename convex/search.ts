import { query } from "./lib/functions";
import { v } from "convex/values";
import { components } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { canViewChapter, canWriteBook, optionalUserId, viewableBook } from "./access";
import type { EntityKind } from "./entityKinds";
import type { WritingKind } from "./writingKinds";
import { snippetOf, type SnippetPart } from "./searchText";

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
    adult: boolean;
    smut: boolean;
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
      adult: book.adult === true || book.smut === true,
      smut: book.smut === true,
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

export type TextHit = {
  bookId: Id<"books">;
  bookTitle: string;
  // The chapter's or document's title.
  chapterTitle: string;
  // The words around the first match, cut so the matches can be marked; empty
  // for a +18 writing the viewer may not read the text of.
  snippet: SnippetPart[];
  mine: boolean;
  adult: boolean;
  smut: boolean;
} & ({ kind: "chapter"; chapterId: Id<"chapters"> } | { kind: "doc"; projectItemId: Id<"projectItems"> });

// Most of the viewer's own projects looked into by a search over everything.
const OWN_PROJECTS = 8;

// Words and phrases inside texts: chapters and project documents, only those
// the viewer may read (a chapter the way the app shows it: published in a
// readable writing, or the viewer's own). With `bookId`, inside that writing
// alone. A +18 writing's text is not shown to anyone who didn't write it
// (the row stays, so the page can blur it).
export const texts = query({
  args: { text: v.string(), bookId: v.optional(v.id("books")), limit: v.optional(v.number()) },
  handler: async (ctx, args): Promise<TextHit[]> => {
    const text = args.text.trim().slice(0, MAX_QUERY);
    if (text.length < MIN_QUERY) return [];
    const limit = Math.min(Math.max(Math.floor(args.limit ?? DEFAULT_LIMIT), 1), MAX_LIMIT);
    const viewerId = await optionalUserId(ctx);
    const scope = args.bookId;

    const books = new Map<Id<"books">, Doc<"books"> | null>();
    const bookOf = async (bookId: Id<"books">) => {
      if (!books.has(bookId)) books.set(bookId, await ctx.db.get(bookId));
      return books.get(bookId) ?? null;
    };
    const scoped = scope === undefined ? null : await viewableBook(ctx, scope, viewerId);
    if (scope !== undefined && scoped === null) return [];

    const chapterHits: TextHit[] = [];
    if (scoped === null || scoped.kind !== "project") {
      // Their own texts (drafts too) first, then everyone's published ones.
      const own =
        viewerId === null
          ? []
          : await ctx.db
              .query("chapters")
              .withSearchIndex("search_text", (q) => {
                const search = q.search("searchText", text).eq("authorId", viewerId);
                return scope === undefined ? search : search.eq("bookId", scope);
              })
              .take(limit * 3);
      const open = await ctx.db
        .query("chapters")
        .withSearchIndex("search_text", (q) => {
          const search = q.search("searchText", text).eq("status", "published");
          return scope === undefined ? search : search.eq("bookId", scope);
        })
        .take(limit * 3);
      const seen = new Set<Id<"chapters">>();
      for (const chapter of [...own, ...open]) {
        if (chapterHits.length >= limit) break;
        if (seen.has(chapter._id)) continue;
        seen.add(chapter._id);
        if (!(await canViewChapter(ctx, chapter, viewerId))) continue;
        const book = await bookOf(chapter.bookId);
        if (book === null || (scope === undefined && book.trashedAt !== undefined)) continue;
        const adult = book.adult === true || book.smut === true;
        const writer = book.ownerId === viewerId || chapter.authorId === viewerId;
        chapterHits.push({
          kind: "chapter",
          chapterId: chapter._id,
          bookId: book._id,
          bookTitle: book.title,
          chapterTitle: chapter.title,
          snippet: adult && !writer ? [] : snippetOf(chapter.searchText ?? "", text),
          mine: chapter.authorId === viewerId,
          adult,
          smut: book.smut === true,
        });
      }
    }

    // A project's documents: inside one project, or, over everything, in the
    // viewer's own recent projects.
    const docHits: TextHit[] = [];
    let projects: Doc<"books">[] = [];
    if (scoped !== null) {
      if (scoped.kind === "project") projects = [scoped];
    } else if (viewerId !== null) {
      const recent = await ctx.db
        .query("books")
        .withIndex("by_owner_and_edited", (q) => q.eq("ownerId", viewerId))
        .order("desc")
        .take(60);
      projects = recent.filter((book) => book.kind === "project" && book.trashedAt === undefined).slice(0, OWN_PROJECTS);
    }
    for (const book of projects) {
      const items = await ctx.db
        .query("projectItems")
        .withSearchIndex("search_text", (q) => q.search("searchText", text).eq("bookId", book._id))
        .take(limit);
      const adult = book.adult === true || book.smut === true;
      const writer = adult ? await canWriteBook(ctx, book, viewerId) : true;
      for (const item of items) {
        if (docHits.length >= limit) break;
        docHits.push({
          kind: "doc",
          projectItemId: item._id,
          bookId: book._id,
          bookTitle: book.title,
          chapterTitle: item.title,
          snippet: adult && !writer ? [] : snippetOf(item.searchText ?? "", text),
          mine: book.ownerId === viewerId,
          adult,
          smut: book.smut === true,
        });
      }
    }

    // One of each in turn, so neither crowds the other out.
    const hits: TextHit[] = [];
    for (let i = 0; hits.length < limit && (i < chapterHits.length || i < docHits.length); i++) {
      if (i < chapterHits.length) hits.push(chapterHits[i]);
      if (i < docHits.length && hits.length < limit) hits.push(docHits[i]);
    }
    return hits;
  },
});
