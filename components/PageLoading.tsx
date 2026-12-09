"use client";

import { Busy, BookPageSkeleton, ListSkeleton, ReadingSkeleton, ShelfSkeleton } from "@/components/Skeleton";
import { useT } from "@/lib/i18n";
import { pageNarrow, pageStandard, pageWide, pageY } from "@/lib/ui";

const widths = { narrow: pageNarrow, standard: pageStandard, wide: pageWide };

// What a route shows while its page is on the way: a skeleton the shape of
// the page, in the page's own width, so nothing jumps when the real one arrives.
export default function PageLoading({
  width,
  variant = "list",
}: {
  width: keyof typeof widths;
  variant?: "list" | "book" | "reading" | "shelf";
}) {
  const t = useT();
  return (
    <main className={`${widths[width]} ${pageY}`}>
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
