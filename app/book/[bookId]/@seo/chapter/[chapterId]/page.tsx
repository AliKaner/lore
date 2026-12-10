import JsonLd from "@/components/JsonLd";
import { chapterJsonLd } from "@/lib/jsonLd";
import { chapterForShare } from "@/lib/shareMeta";

// A chapter: its dates, length and language, and the writing it is part of.
// Not for a draft, a chapter of a private or +18 writing, or one paired with
// some other writing's id. Its text is never here.
export default async function ChapterStructuredData({
  params,
}: {
  params: Promise<{ bookId: string; chapterId: string }>;
}) {
  const { bookId, chapterId } = await params;
  const chapter = await chapterForShare(chapterId);
  return chapter && chapter.bookId === bookId && !chapter.book.adult ? <JsonLd data={chapterJsonLd(chapter)} /> : null;
}
