"use client";

import { Clock, type LucideIcon } from "lucide-react";
import { KIND_ICON } from "@/components/entity/shared";
import type { ProjectIcon as IconKey, ProjectRecord } from "@/convex/projectStyle";
import { useI18n } from "@/lib/i18n";
import { useEntityKinds } from "@/lib/localized";
import { ICON_COMPONENTS, colorHex } from "@/lib/projectStyle";

// What marks a document that is a record: its kind's own icon (a person for
// a character, a clock for an event…).
export function recordIcon(record: ProjectRecord): LucideIcon {
  return record === "event" ? Clock : KIND_ICON[record];
}

// A record kind's name and the hint in its name field, in the reader's language.
export function useRecordInfo() {
  const { t } = useI18n();
  const kinds = useEntityKinds();
  return (record: ProjectRecord) =>
    record === "event"
      ? { label: t("Olay"), placeholder: t("Ne oldu? (Kuzey Limanı yandı)") }
      : { label: kinds[record].label, placeholder: kinds[record].namePlaceholder };
}

// A folder's or document's icon in its colour; `fallback` draws when none was chosen.
export default function ProjectIcon({
  icon,
  color,
  fallback: Fallback,
  className,
}: {
  icon: string | null | undefined;
  color: string | null | undefined;
  fallback: LucideIcon;
  className?: string;
}) {
  const known = icon && icon in ICON_COMPONENTS ? ICON_COMPONENTS[icon as IconKey] : null;
  const Icon = known ?? Fallback;
  return <Icon aria-hidden="true" className={className} style={{ color: colorHex(color) ?? undefined }} />;
}
