"use client";

import { useState } from "react";
import { useConvex } from "convex/react";
import { Download } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { download, slugify, toMarkdown } from "@/lib/exportFormats";
import { useT } from "@/lib/i18n";
import { buttonSecondary } from "@/lib/ui";

// Downloads every writing as Markdown (all branches, drafts and notes as
// footnotes) in one ZIP.
export default function BackupButton() {
  const convex = useConvex();
  const t = useT();
  const [state, setState] = useState<{ kind: "idle" } | { kind: "busy"; done: number; total: number } | { kind: "error" }>({
    kind: "idle",
  });

  async function run() {
    try {
      const books: { _id: Id<"books">; title: string }[] = [];
      for (let cursor: string | null = null; ; ) {
        const page: { page: { _id: Id<"books">; title: string }[]; isDone: boolean; continueCursor: string } =
          await convex.query(api.exports.myBooksPage, { paginationOpts: { numItems: 100, cursor } });
        books.push(...page.page);
        if (page.isDone) break;
        cursor = page.continueCursor;
      }
      setState({ kind: "busy", done: 0, total: books.length });
      const { zipSync, strToU8 } = await import("fflate");
      const files: Record<string, Uint8Array> = {};
      const folder = `booktions-${t("yedek")}`;
      const used = new Set<string>();
      for (const [i, book] of books.entries()) {
        const data = await convex.query(api.exports.bookForExport, { bookId: book._id });
        if (data) {
          let name = slugify(data.book.title);
          while (used.has(name)) name += "-2";
          used.add(name);
          files[`${folder}/${name}.md`] = strToU8(toMarkdown(data, { scope: "all", includeNotes: true }));
        }
        setState({ kind: "busy", done: i + 1, total: books.length });
      }
      const stamp = new Date().toISOString().slice(0, 10);
      const zipped = zipSync(files, { level: 6 });
      download(new Blob([zipped as BlobPart], { type: "application/zip" }), `${folder}-${stamp}.zip`);
      setState({ kind: "idle" });
    } catch {
      setState({ kind: "error" });
    }
  }

  const busy = state.kind === "busy";
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <button
        type="button"
        onClick={() => void run()}
        disabled={busy}
        className={`${buttonSecondary} disabled:cursor-wait`}
      >
        <Download aria-hidden="true" className="h-4 w-4" />
        {busy ? `${t("Hazırlanıyor…")} ${state.done}/${state.total}` : t("Tüm yazılarımı indir (.zip)")}
      </button>
      {state.kind === "error" && (
        <span role="alert" className="text-sm text-red-700">
          {t("Yedek hazırlanamadı. Bağlantını kontrol edip tekrar dene.")}
        </span>
      )}
    </div>
  );
}
