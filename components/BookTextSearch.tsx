"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { Search } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { TextHit } from "@/convex/search";
import { Snippet } from "@/components/SearchRow";
import { useT } from "@/lib/i18n";
import { useDebounce } from "@/lib/useDebounce";
import { inputBase } from "@/lib/ui";

const MIN = 2;
const ROOM = 10;

// Finds a word or phrase inside one writing's own text: its chapters, or a
// project's documents. Only what the viewer may read comes back. Without
// `onOpen` a result is a link to the chapter (or to the project with the
// document open); with it, the parent opens the result itself.
export default function BookTextSearch({
  bookId,
  onOpen,
}: {
  bookId: Id<"books">;
  onOpen?: (hit: TextHit) => void;
}) {
  const t = useT();
  const [text, setText] = useState("");
  const query = text.trim();
  const settled = useDebounce(query, 300);
  const hits = useQuery(api.search.texts, settled.length >= MIN ? { text: settled, bookId, limit: ROOM } : "skip");
  const waiting = query.length >= MIN && (settled !== query || hits === undefined);

  return (
    <div>
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t("Bu yazıda ara…")}
          aria-label={t("Bu yazıda ara")}
          autoComplete="off"
          className={`${inputBase} pl-9`}
        />
      </div>
      {query.length >= MIN && (
        <div aria-live="polite" className={`mt-2 transition-opacity ${waiting ? "opacity-60" : ""}`}>
          {hits === undefined || settled !== query ? (
            <p className="px-1 py-2 text-sm text-muted">{t("Aranıyor…")}</p>
          ) : hits.length === 0 ? (
            <p className="px-1 py-2 text-sm text-muted">{t("Bu yazıda sonuç bulunamadı.")}</p>
          ) : (
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
              {hits.map((hit) => {
                const id = hit.kind === "chapter" ? hit.chapterId : hit.projectItemId;
                const row = (
                  <>
                    <span className="block truncate text-sm font-medium text-foreground">{hit.chapterTitle}</span>
                    <Snippet parts={hit.snippet} adult={hit.adult} />
                  </>
                );
                const className = "block w-full px-3 py-2 text-left transition-colors hover:bg-accent-soft/40";
                return (
                  <li key={id}>
                    {onOpen ? (
                      <button type="button" onClick={() => onOpen(hit)} className={className}>
                        {row}
                      </button>
                    ) : (
                      <Link
                        href={hit.kind === "chapter" ? `/book/${hit.bookId}/chapter/${hit.chapterId}` : `/book/${hit.bookId}?doc=${hit.projectItemId}`}
                        className={className}
                      >
                        {row}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
