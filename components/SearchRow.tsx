"use client";

import { BookOpen, Globe2, Lock, Sparkles } from "lucide-react";
import OwlAvatar from "@/components/OwlAvatar";
import StoredImage from "@/components/StoredImage";
import type { SearchHit } from "@/lib/searchHits";
import { useT } from "@/lib/i18n";

// The headings over each kind of result, as t() keys.
export const GROUP_TITLE: Record<SearchHit["group"], string> = {
  user: "Yazarlar",
  book: "Yazılar",
  world: "Dünyalar",
  entity: "Evren kayıtları",
};

const ICON = { book: BookOpen, world: Globe2, entity: Sparkles } as const;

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

export function HitText({ hit }: { hit: SearchHit }) {
  const t = useT();
  const line = [hit.label ? t(hit.label) : null, hit.note].filter(Boolean).join(" · ");
  return (
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-1.5">
        <span className="truncate text-sm font-medium text-foreground">{hit.title}</span>
        {hit.locked && <Lock aria-label={t("Özel")} className="h-3 w-3 shrink-0 text-muted" />}
      </span>
      {line && <span className="block truncate text-xs text-muted">{line}</span>}
    </span>
  );
}
