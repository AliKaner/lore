"use client";

import { EditorContent, useEditor, type Editor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef } from "react";
import { AuthorNoteHidden, ReadingAids, type NameEntry } from "@/lib/editorExtensions";
import { DocLink } from "@/lib/docLink";
import { LyricsMarks } from "@/lib/lyrics";
import { PoemBlock } from "@/lib/poetryExtension";

// The read-only side of the editor, in a file of its own: pages that only show
// a text don't download the writing tools.

export const EMPTY_NAMES: NameEntry[] = [];

export function parseContent(content: string): JSONContent | string {
  if (content.trim().length === 0) return "";
  try {
    return JSON.parse(content) as JSONContent;
  } catch {
    return content;
  }
}

const prose =
  "leading-7 text-foreground [&_p]:mb-3 [&_h1]:text-2xl [&_h1]:font-semibold [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:mt-5 [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_blockquote]:border-l-2 [&_blockquote]:border-caramel [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:text-muted";

// Keeps name highlighting and bionic reading in step with props.
export function useReadingAids(editor: Editor | null, names: NameEntry[], bionic: boolean) {
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.commands.setReadingAids({ names, bionic });
  }, [editor, names, bionic]);
}

export function ChapterReader({
  content,
  names = EMPTY_NAMES,
  bionic = false,
  lyrics = false,
}: {
  content: string;
  names?: NameEntry[];
  bionic?: boolean;
  // Song lyrics: chords above the line, section labels as headings.
  lyrics?: boolean;
}) {
  const editor = useEditor({
    editable: false,
    immediatelyRender: false,
    extensions: [StarterKit, PoemBlock, DocLink, AuthorNoteHidden, ReadingAids, ...(lyrics ? [LyricsMarks.configure({ reading: true })] : [])],
    content: parseContent(content),
  });
  // The text can change under a reader (a writer takes a spelling suggestion,
  // a co-author saves): what is on the page follows it.
  const shown = useRef(content);
  useEffect(() => {
    if (!editor || shown.current === content) return;
    shown.current = content;
    editor.commands.setContent(parseContent(content));
  }, [editor, content]);
  useReadingAids(editor, names, bionic);
  return <EditorContent editor={editor} className={`${prose} reading-surface`} />;
}
