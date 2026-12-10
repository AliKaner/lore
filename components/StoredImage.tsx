"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

// A picture from Convex storage (a profile photo, a wallpaper), or the
// fallback when there is none. `width` and `height` are the shape the picture
// is shown in (its box, not its pixels): the browser reserves that room before
// the picture arrives, so nothing jumps.
export default function StoredImage({
  storageId,
  alt,
  className,
  fallback = null,
  width,
  height,
}: {
  storageId?: Id<"_storage">;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
  width?: number;
  height?: number;
}) {
  const url = useQuery(api.files.getUrl, storageId ? { storageId } : "skip");
  if (!url) return <>{fallback}</>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} width={width} height={height} className={`object-cover ${className ?? ""}`} loading="lazy" decoding="async" />;
}
