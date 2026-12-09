"use client";

import { useMutation } from "convex/react";
import { Building2, Dna, Flag, MapPin, Package, ScrollText, Skull, Sword, User, Users, X } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { markStyleOf, type EntityKind } from "@/convex/entityKinds";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, isImageType } from "@/convex/imageTypes";
import { useT } from "@/lib/i18n";

export type Chip = { _id: Id<"entities">; kind: EntityKind; name: string };

export const eyebrow = "text-[10px] font-semibold uppercase tracking-[0.18em]";

// A kind's icon, client-side only (convex/entityKinds.ts is shared with the
// backend and stays plain data).
export const KIND_ICON: Record<EntityKind, typeof User> = {
  character: User,
  place: MapPin,
  country: Flag,
  race: Dna,
  group: Users,
  building: Building2,
  weapon: Sword,
  item: Package,
  creature: Skull,
  quest: ScrollText,
};

// A kind's icon in a small tinted diamond: caramel for people, sapphire for
// places, ink for everything else.
export function KindGlyph({ kind, size = "sm" }: { kind: EntityKind; size?: "sm" | "lg" }) {
  const tone = {
    character: "bg-caramel-soft text-caramel-strong",
    place: "bg-sapphire-soft text-sapphire",
    thing: "bg-accent-soft text-accent",
  }[markStyleOf(kind)];
  const Icon = KIND_ICON[kind];
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full ${tone} ${
        size === "lg" ? "h-16 w-16" : "h-5 w-5"
      }`}
    >
      <Icon className={size === "lg" ? "h-8 w-8" : "h-3 w-3"} />
    </span>
  );
}

export function EntityChip({
  chip,
  onOpen,
  href,
  onRemove,
}: {
  chip: Chip;
  onOpen?: () => void;
  href?: string;
  onRemove?: () => void;
}) {
  const body = (
    <>
      <KindGlyph kind={chip.kind} />
      <span className="truncate">{chip.name}</span>
    </>
  );
  const bodyClass =
    "inline-flex min-w-0 items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-sm transition-colors";
  const t = useT();
  return (
    <span className="group inline-flex max-w-full items-center rounded-full border border-border bg-surface hover:border-border-hover">
      {href ? (
        <a href={href} className={`${bodyClass} hover:text-accent`}>
          {body}
        </a>
      ) : onOpen ? (
        <button type="button" onClick={onOpen} className={`${bodyClass} hover:text-accent`}>
          {body}
        </button>
      ) : (
        <span className={bodyClass}>{body}</span>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("{name} bağlantısını kaldır", { name: chip.name })}
          className="-ml-1 mr-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-accent-soft hover:text-foreground active:scale-90"
        >
          <X aria-hidden="true" className="h-3 w-3" />
        </button>
      )}
    </span>
  );
}

// The file picker's filter: the types the server accepts (convex/imageTypes.ts).
export const IMAGE_ACCEPT = IMAGE_TYPES.join(",");

// Uploads one picture to Convex storage and returns its id.
export function useImageUpload() {
  const generateUploadUrl = useMutation(api.files.generateUploadUrl);
  const register = useMutation(api.files.register);
  const t = useT();
  return async (file: File): Promise<Id<"_storage">> => {
    if (!isImageType(file.type)) throw new Error(t("Yalnızca PNG, JPEG, WebP, GIF ve AVIF görseller yüklenebilir."));
    if (file.size > MAX_IMAGE_BYTES) throw new Error(t("{name} 10 MB'tan büyük.", { name: file.name }));
    const uploadUrl = await generateUploadUrl();
    const result = await fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": file.type },
      body: file,
    });
    if (!result.ok) throw new Error(t("Görsel yüklenemedi, tekrar dener misin?"));
    const { storageId } = (await result.json()) as { storageId: Id<"_storage"> };
    const { error } = await register({ storageId });
    if (error) throw new Error(error);
    return storageId;
  };
}

export function errorText(err: unknown) {
  const message = err instanceof Error ? err.message : "";
  const match = /Uncaught Error: ([^\n]+)/u.exec(message);
  if (match) return match[1];
  // Shown through the toaster (or t), which translates it.
  return message && !message.includes("[CONVEX") ? message : "Kaydedilemedi. Bağlantını kontrol edip tekrar dene.";
}
