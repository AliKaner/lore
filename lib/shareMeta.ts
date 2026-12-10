import { cache } from "react";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ENTITY_KINDS } from "@/convex/entityKinds";
import { KINDS } from "@/lib/writingKinds";

// What a shared link shows in WhatsApp, X, Telegram…: the writing's title,
// kind and author. Only open writings are found; a private one (or a broken
// link) gets the site's own card. A +18 or smut writing gets a generic card
// instead (no title, description, author or text), because a link preview
// shows it to people who never confirmed their age. The same data feeds the
// pages' metadata, structured data and social cards; each loader is cached
// per request so those three share one round trip.

// Enough for any card or description; also keeps the tag-stripping regex
// below from chewing through a huge stored text.
const MAX_SOURCE = 4096;

function plainText(content: string, max = 180) {
  let text = content;
  try {
    // Blocks are separated by a space; text runs inside one block (a bold
    // half-word next to a plain half) are not.
    const walk = (node: { text?: string; content?: unknown[] }): string => {
      if (typeof node.text === "string") return node.text;
      let out = "";
      let prevInline = false;
      for (const child of (node.content ?? []) as { text?: string }[]) {
        const inline = typeof child.text === "string";
        if (out && !(inline && prevInline)) out += " ";
        out += walk(child);
        prevInline = inline;
      }
      return out;
    };
    const parsed: unknown = JSON.parse(content);
    // Plain text that happens to be valid JSON ("1984") is still plain text.
    if (!parsed || typeof parsed !== "object") throw new Error("not a document");
    text = walk(parsed as { content?: unknown[] });
  } catch {
    text = content.slice(0, MAX_SOURCE).replace(/<[^<>]+>/gu, " ");
  }
  const flat = text.slice(0, MAX_SOURCE).replace(/\s+/gu, " ").trim();
  if (flat.length <= max) return flat;
  let cut = max - 1;
  // Never leave half of an emoji (a lone high surrogate) at the cut.
  if (/[\uD800-\uDBFF]/u.test(flat[cut - 1] ?? "")) cut--;
  return `${flat.slice(0, cut).trimEnd()}…`;
}

export type BookShare = {
  id: string;
  title: string;
  description: string | null;
  // The kind's label ("Kitap"), or "+18" on the generic card.
  kind: string;
  // The kind itself; null on the generic card.
  kindKey: keyof typeof KINDS | null;
  author: string | null;
  authorId: string | null;
  language: "tr" | "en" | null;
  createdAt: number;
  updatedAt: number;
  // A public-domain work: `author` is then its original writer.
  classic: boolean;
  adult: boolean;
};

// How a card or a description names the writer: "@username", or a classic's
// writer as they are known.
export const authorLabel = (book: Pick<BookShare, "author" | "classic">) =>
  book.author ? (book.classic ? book.author : `@${book.author}`) : undefined;

export const bookForShare = cache(async (bookId: string): Promise<BookShare | null> => {
  try {
    const book = await fetchQuery(api.books.get, { bookId: bookId as Id<"books"> });
    if (!book || book.visibility !== "public") return null;
    const when = { createdAt: book.createdAt, updatedAt: book.lastEditedAt ?? book.createdAt };
    if (book.adult === true || book.smut === true) {
      return {
        id: book._id,
        title: "Yetişkinlere göre bir yazı",
        description: "Bu yazı +18 içerik barındırabilir. Okumak için Booktions'ta yaşını onayla.",
        kind: "+18",
        kindKey: null,
        author: null,
        authorId: null,
        language: null,
        ...when,
        classic: false,
        adult: true,
      };
    }
    const author = await fetchQuery(api.users.publicProfile, { userId: book.ownerId }).catch(() => null);
    const kindKey = book.kind ?? "book";
    return {
      id: book._id,
      title: book.title,
      description: book.description ?? null,
      kind: KINDS[kindKey].label,
      kindKey,
      author: book.classic?.author ?? author?.username ?? null,
      authorId: book.ownerId,
      language: book.language ?? null,
      ...when,
      classic: book.classic !== undefined,
      adult: false,
    };
  } catch {
    return null;
  }
});

// A chapter's preview is decided by the book the chapter really belongs to,
// not by the book id in the link: `bookId` says which that is, and a link
// whose book id differs gets no preview.
export const chapterForShare = cache(async (chapterId: string) => {
  try {
    const chapter = await fetchQuery(api.chapters.get, { chapterId: chapterId as Id<"chapters"> });
    if (!chapter || chapter.status !== "published") return null;
    const book = await bookForShare(chapter.bookId);
    if (!book) return null;
    // A branch may be written by someone other than the writing's owner.
    const author = book.adult
      ? null
      : chapter.authorId === book.authorId
        ? book.author
        : ((await fetchQuery(api.users.publicProfile, { userId: chapter.authorId }).catch(() => null))?.username ?? null);
    return {
      id: chapter._id as string,
      bookId: chapter.bookId as string,
      book,
      title: book.adult ? book.title : chapter.title,
      excerpt: book.adult ? "" : plainText(chapter.content),
      author,
      words: book.adult ? null : (chapter.words ?? null),
      createdAt: chapter.createdAt,
      updatedAt: chapter.updatedAt ?? chapter.createdAt,
    };
  } catch {
    return null;
  }
});

export type ProfileShare = {
  id: string;
  username: string;
  // What the page calls them: "@username", or a classic's writer by name.
  name: string;
  bio: string | null;
  // Open writings that are not +18 (every classic counts for a classic's author).
  bookCount: number;
  // Whether a search engine may list this page: the writer has something open to read.
  indexable: boolean;
  createdAt: number;
};

// A writer's page. A profile is found by its address, but only a writer with
// at least one open, not-+18 writing is worth listing.
export const profileForShare = cache(async (userId: string): Promise<ProfileShare | null> => {
  try {
    const profile = await fetchQuery(api.users.publicProfile, { userId: userId as Id<"users"> });
    if (!profile?.username) return null;
    const books = await fetchQuery(api.books.listPublicByOwner, { userId: profile._id });
    const bookCount = books.filter((book) => book.adult !== true && book.smut !== true).length;
    return {
      id: profile._id,
      username: profile.username,
      name: profile.classicAuthor ?? `@${profile.username}`,
      bio: profile.bio?.trim() || null,
      bookCount,
      indexable: bookCount > 0 || profile.classicAuthor !== undefined,
      createdAt: profile.createdAt,
    };
  } catch {
    return null;
  }
});

export type ListShare = {
  id: string;
  title: string;
  description: string | null;
  owner: string | null;
  ownerId: string;
  // The writings a search engine may name (open, not +18), at most MAX_LIST_ITEMS.
  books: { id: string; title: string }[];
  updatedAt: number;
};

const MAX_LIST_ITEMS = 30;

// A reading list. Only an open list is found; its +18 writings are left out
// of every name and count, since a link preview or a search result shows them
// to people who never confirmed their age.
export const listForShare = cache(async (listId: string): Promise<ListShare | null> => {
  try {
    const list = await fetchQuery(api.readingLists.get, { listId: listId as Id<"readingLists"> });
    if (!list || list.visibility !== "public") return null;
    return {
      id: list._id,
      title: list.title,
      description: list.description?.trim() || null,
      owner: list.owner.username,
      ownerId: list.owner._id,
      books: list.books
        .filter((book) => book.adult !== true && book.smut !== true)
        .slice(0, MAX_LIST_ITEMS)
        .map((book) => ({ id: book._id as string, title: book.title })),
      updatedAt: list.updatedAt,
    };
  } catch {
    return null;
  }
});

// A character, place or other world entry shown through an open writing. The
// writing decides: a private one has no preview, a +18 one a generic card.
export const entityForShare = cache(async (bookId: string, entityId: string) => {
  try {
    const [entity, book] = await Promise.all([
      fetchQuery(api.entities.get, { entityId: entityId as Id<"entities">, bookId: bookId as Id<"books"> }),
      bookForShare(bookId),
    ]);
    if (!entity || !book) return null;
    return {
      id: entity._id as string,
      bookId,
      book,
      name: book.adult ? book.title : entity.name,
      kind: book.adult ? "+18" : ENTITY_KINDS[entity.kind].label,
      summary: book.adult ? "" : plainText(entity.summary ?? ""),
      updatedAt: entity.updatedAt,
    };
  } catch {
    return null;
  }
});

export type QuoteShare = {
  id: string;
  quote: string;
  bookId: string;
  bookTitle: string;
  chapterId: string;
  chapterTitle: string;
  kind: string;
  author: string | null;
  authorId: string;
  // A public-domain work: `author` is then its original writer.
  classic: boolean;
  language: "tr" | "en" | null;
  sharedAt: number;
};

// A passage a reader made public (convex/quotes.ts `share`). The backend
// finds it only while its chapter is published in an open, not-+18 writing.
export const quoteForShare = cache(async (quoteId: string): Promise<QuoteShare | null> => {
  try {
    const found = await fetchQuery(api.seo.publicQuote, { quoteId });
    if (!found) return null;
    const author =
      found.classicAuthor ?? (await fetchQuery(api.users.publicProfile, { userId: found.ownerId }).catch(() => null))?.username ?? null;
    return {
      id: quoteId,
      quote: found.quote,
      bookId: found.bookId,
      bookTitle: found.bookTitle,
      chapterId: found.chapterId,
      chapterTitle: found.chapterTitle,
      kind: KINDS[found.bookKind].label,
      author,
      authorId: found.ownerId,
      classic: found.classicAuthor !== null,
      language: found.language,
      sharedAt: found.sharedAt,
    };
  } catch {
    return null;
  }
});
