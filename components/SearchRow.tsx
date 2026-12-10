"use client";

import { BookOpen, FileText, Globe2, Lock, Sparkles } from "lucide-react";
import OwlAvatar from "@/components/OwlAvatar";
import StoredImage from "@/components/StoredImage";
import type { SearchHit } from "@/lib/searchHits";
import type { SnippetPart } from "@/convex/searchText";
import { ContentBadges } from "@/components/AdultGate";
import { useT } from "@/lib/i18n";

// The headings over each kind of result, as t() keys.
export const GROUP_TITLE: Record<SearchHit["group"], string> = {
  user: "Yazarlar",
  book: "Yazılar",
  text: "Metinlerde",
  world: "Dünyalar",
  entity: "Evren kayıtları",
};

const ICON = { book: BookOpen, text: FileText, world: Globe2, entity: Sparkles } as const;

// What stands at the left of a result: the writer's picture, or the kind's mark.
export function HitMark({ hit }: { hit: SearchHit }) {
  if (hit.group === "user") {
    return (
      <span className="relative inline-flex h-8 w-8 shrink-0 overflow-hidden rounded-full">
        <StoredImage storageId={hit.avatarStorageId ?? undefined} alt="" className="h-full w-full" fallback={<OwlAvatar seed={hit.id} />} />
      </span>
    );
  }
  const Icon = ICON[hit.group];
  return (
    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft/60 text-accent">
      <Icon aria-hidden="true" className="h-4 w-4" />
    </span>
  );
}

// The words around a match, the matched ones marked. A +18 writing the viewer
// did not write sends no words: a blurred stand-in says so.
export function Snippet({ parts, adult }: { parts: SnippetPart[]; adult: boolean }) {
  const t = useT();
  if (parts.length === 0) {
    if (!adult) return null;
    return (
      <span className="mt-0.5 flex items-center gap-2 text-xs text-muted">
        <span aria-hidden="true" className="select-none truncate blur-sm">
          ••••••••••••••••••••••••
        </span>
        <span className="shrink-0">{t("+18 · metin gizli")}</span>
      </span>
    );
  }
  return (
    <span className="mt-0.5 line-clamp-2 block text-xs leading-relaxed text-muted">
      {parts.map((part, index) =>
        part.hit ? (
          <mark key={index} className="rounded-[3px] bg-caramel-soft text-foreground">
            {part.text}
          </mark>
        ) : (
          part.text
        ),
      )}
    </span>
  );
}

export function HitText({ hit }: { hit: SearchHit }) {
  const t = useT();
  const line = [hit.label ? t(hit.label) : null, hit.note].filter(Boolean).join(" · ");
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-1.5">
        <span className="truncate text-sm font-medium text-foreground">{hit.title}</span>
        {hit.locked && <Lock aria-label={t("Özel")} className="h-3 w-3 shrink-0 text-muted" />}
        <ContentBadges adult={hit.adult} smut={hit.smut} />
      </span>
      {line && <span className="block truncate text-xs text-muted">{line}</span>}
      {hit.snippet && <Snippet parts={hit.snippet} adult={hit.adult === true} />}
    </span>
  );
}
