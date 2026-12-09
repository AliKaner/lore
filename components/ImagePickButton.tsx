"use client";

import { useState, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, isImageType } from "@/convex/imageTypes";

// Picks an image, uploads it to storage and hands back its id.
function useImageUpload(onUploaded: (storageId: Id<"_storage">) => void) {
  const generateUploadUrl = useMutation(api.files.generateUploadUrl);
  const register = useMutation(api.files.register);
  const showToast = useToast();
  const [uploading, setUploading] = useState(false);
  const t = useT();

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!isImageType(file.type)) return showToast(t("Yalnızca PNG, JPEG, WebP, GIF ve AVIF görseller yüklenebilir."));
    if (file.size > MAX_IMAGE_BYTES) return showToast(t("Görsel 10 MB'tan büyük olamaz."));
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
      const { error } = await register({ storageId });
      if (error) throw new Error(error);
      onUploaded(storageId);
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setUploading(false);
    }
  }

  return { uploading, onChange: (event: React.ChangeEvent<HTMLInputElement>) => void handleFileChange(event) };
}

const cameraIcon = (
  <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="14" height="12" rx="2" />
    <path d="M3.5 13.5l4-4 3 3 2-2 4 4" />
    <circle cx="13" cy="8" r="1.3" />
  </svg>
);

const spinner = <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current/30 border-t-current" />;

// An upload control as a visible button: one a visitor on a touch screen (no
// hover) can find, and one that only ever covers its own small box, so it
// can never swallow a click meant for the picture beside it.
export function ImagePickButton({
  label,
  onUploaded,
  className,
  children,
}: {
  label: string;
  onUploaded: (storageId: Id<"_storage">) => void;
  className?: string;
  children?: ReactNode;
}) {
  const { uploading, onChange } = useImageUpload(onUploaded);
  const t = useT();

  return (
    <label
      title={t(label)}
      className={`inline-flex cursor-pointer items-center gap-1.5 focus-within:ring-2 focus-within:ring-accent ${uploading ? "pointer-events-none opacity-70" : ""} ${className ?? ""}`}
    >
      {uploading ? spinner : cameraIcon}
      {children}
      <input type="file" accept={IMAGE_TYPES.join(",")} className="sr-only" onChange={onChange} disabled={uploading} />
    </label>
  );
}
