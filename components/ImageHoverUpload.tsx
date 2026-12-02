"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";

const MAX_BYTES = 10 * 1024 * 1024;

// An upload control with no footprint of its own: lay it over the picture
// it replaces (the parent needs `relative`). Invisible until hovered, or
// while uploading, so the picture itself stays the point, not a separate
// "choose a picture" card beside it.
export default function ImageHoverUpload({
  label,
  onUploaded,
  className,
}: {
  label: string;
  onUploaded: (storageId: Id<"_storage">) => void;
  className?: string;
}) {
  const generateUploadUrl = useMutation(api.files.generateUploadUrl);
  const showToast = useToast();
  const [uploading, setUploading] = useState(false);
  const t = useT();

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) return showToast(t("Bir görsel dosyası seç."));
    if (file.size > MAX_BYTES) return showToast(t("Görsel 10 MB'tan büyük olamaz."));
    setUploading(true);
    try {
      const uploadUrl = await generateUploadUrl();
      const result = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!result.ok) throw new Error(t("Görsel yüklenemedi, tekrar dener misin?"));
      const { storageId } = (await result.json()) as { storageId: Id<"_storage"> };
      onUploaded(storageId);
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  return (
    <label
      title={t(label)}
      className={`group absolute inset-0 flex cursor-pointer flex-col items-center justify-center gap-1.5 text-on-ink transition-colors ${
        uploading ? "bg-ink/55" : "bg-transparent hover:bg-ink/55"
      } ${className ?? ""}`}
    >
      <span className={`flex flex-col items-center gap-1.5 ${uploading ? "" : "opacity-0 group-hover:opacity-100"}`}>
        {uploading ? (
          <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
        ) : (
          <>
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
              <rect x="3" y="4" width="14" height="12" rx="2" />
              <path d="M3.5 13.5l4-4 3 3 2-2 4 4" />
              <circle cx="13" cy="8" r="1.3" />
            </svg>
            <span className="text-[11px] font-medium">{t(label)}</span>
          </>
        )}
      </span>
      <input
        type="file"
        accept="image/*"
        className="sr-only"
        onChange={(event) => void handleFileChange(event)}
        disabled={uploading}
      />
    </label>
  );
}
