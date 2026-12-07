"use client";

import { Busy, BookPageSkeleton, ListSkeleton, ReadingSkeleton, ShelfSkeleton } from "@/components/Skeleton";
import { useT } from "@/lib/i18n";

// What a route shows while its page is on the way: a skeleton the shape of
// the page, so nothing jumps when the real one arrives.
export default function PageLoading({ variant = "list" }: { variant?: "list" | "book" | "reading" | "shelf" }) {
  const t = useT();
  return (
    <main className={`mx-auto px-4 py-10 sm:px-6 ${variant === "reading" ? "max-w-3xl" : "max-w-5xl"}`}>
      <Busy label={t("Yükleniyor…")}>
        {variant === "book" && <BookPageSkeleton />}
        {variant === "reading" && <ReadingSkeleton />}
        {variant === "shelf" && (
          <>
            <ListSkeleton rows={0} />
            <div className="mt-8">
              <ShelfSkeleton />
            </div>
          </>
        )}
        {variant === "list" && <ListSkeleton />}
      </Busy>
    </main>
  );
}
