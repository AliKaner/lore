import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { KINDS } from "@/lib/writingKinds";

// What a shared link shows in WhatsApp, X, Telegram…: the writing's title,
// kind and author. Only open writings are found; a private one (or a broken
// link) gets the site's own card. A +18 or smut writing gets a generic card
// instead (no title, description, author or text), because a link preview
// shows it to people who never confirmed their age.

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
  title: string;
  description: string | null;
  kind: string;
  author: string | null;
  adult: boolean;
};

export async function bookForShare(bookId: string): Promise<BookShare | null> {
  try {
    const book = await fetchQuery(api.books.get, { bookId: bookId as Id<"books"> });
    if (!book || book.visibility !== "public") return null;
    if (book.adult === true || book.smut === true) {
      return {
        title: "Yetişkinlere göre bir yazı",
        description: "Bu yazı +18 içerik barındırabilir. Okumak için Booktions'ta yaşını onayla.",
        kind: "+18",
        author: null,
        adult: true,
      };
    }
    const author = await fetchQuery(api.users.publicProfile, { userId: book.ownerId }).catch(() => null);
    return {
      title: book.title,
      description: book.description ?? null,
      kind: KINDS[book.kind ?? "book"].label,
      author: author?.username ?? null,
      adult: false,
    };
  } catch {
    return null;
  }
}

// A chapter's preview is decided by the book the chapter really belongs to,
// not by the book id in the link: `bookId` says which that is, and a link
// whose book id differs gets no preview.
export async function chapterForShare(chapterId: string) {
  try {
    const chapter = await fetchQuery(api.chapters.get, { chapterId: chapterId as Id<"chapters"> });
    if (!chapter || chapter.status !== "published") return null;
    const book = await bookForShare(chapter.bookId);
    if (!book) return null;
    return {
      bookId: chapter.bookId as string,
      book,
      title: book.adult ? book.title : chapter.title,
      excerpt: book.adult ? "" : plainText(chapter.content),
    };
  } catch {
    return null;
  }
}
