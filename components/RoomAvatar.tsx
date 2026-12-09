"use client";

import OwlAvatar from "@/components/OwlAvatar";
import StoredImage from "@/components/StoredImage";
import type { Id } from "@/convex/_generated/dataModel";

// A person at a writing table: their photo (or their owl), ringed in the
// colour they have at this table.
export default function RoomAvatar({
  id,
  photo,
  color,
  className = "h-5 w-5",
}: {
  id: string;
  photo?: Id<"_storage"> | null;
  color: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      style={{ boxShadow: `0 0 0 2px ${color}` }}
      className={`relative inline-flex shrink-0 overflow-hidden rounded-full ${className}`}
    >
      <StoredImage storageId={photo ?? undefined} alt="" className="h-full w-full" fallback={<OwlAvatar seed={id} />} />
    </span>
  );
}
