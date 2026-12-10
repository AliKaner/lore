import { v, type Infer } from "convex/values";

// The language a writing is written in: picks the word list for completion.
export const bookLanguageValidator = v.union(v.literal("tr"), v.literal("en"));
export type BookLanguage = Infer<typeof bookLanguageValidator>;

// A fiction genre, set on a book or story: a small, optional flourish on
// top of its kind. "sciFi" also changes the cover's material (see
// BookCover's `materialFor`); the rest are a label for now.
export const genreValidator = v.union(
  v.literal("fantasy"),
  v.literal("sciFi"),
  v.literal("romance"),
  v.literal("mystery"),
  v.literal("horror"),
  v.literal("historical"),
);
export type Genre = Infer<typeof genreValidator>;

// Whether the writer has finished a writing. Unset reads as "ongoing".
export const bookStatusValidator = v.union(v.literal("ongoing"), v.literal("complete"));
export type BookStatus = Infer<typeof bookStatusValidator>;

export const writingKindValidator = v.union(
  v.literal("book"),
  v.literal("story"),
  v.literal("poetry"),
  v.literal("lyrics"),
  v.literal("essay"),
  v.literal("column"),
  v.literal("interview"),
  v.literal("journal"),
  v.literal("diary"),
  v.literal("project"),
);

export type WritingKind = Infer<typeof writingKindValidator>;

// Fiction and poetry invite readers to write their own branches (a poem's
// branch is a "nazire"); non-fiction and personal writing stay single-author.
const OPEN_TO_BRANCHES: Record<WritingKind, boolean> = {
  book: true,
  story: true,
  poetry: true,
  // A song stays its writer's.
  lyrics: false,
  essay: false,
  column: false,
  interview: false,
  journal: false,
  diary: false,
  // A folder tree of notes and documents, not a chain of chapters.
  project: false,
};

// Books created before writing kinds existed have no `kind`; they are books.
export function kindOf(book: { kind?: WritingKind }): WritingKind {
  return book.kind ?? "book";
}

export function isOpenToBranches(book: { kind?: WritingKind }): boolean {
  return OPEN_TO_BRANCHES[kindOf(book)];
}
