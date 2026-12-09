"use client";

import { use } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { Id } from "@/convex/_generated/dataModel";
import EntityView from "@/components/entity/EntityView";
import { useT } from "@/lib/i18n";
import { pageWide, pageY } from "@/lib/ui";

export default function BookEntityPage({
  params,
}: {
  params: Promise<{ bookId: Id<"books">; entityId: Id<"entities"> }>;
}) {
  const { bookId, entityId } = use(params);
  const t = useT();
  return (
    <main className={`${pageWide} ${pageY}`}>
      <Link href={`/book/${bookId}`} className="link-draw inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-foreground">
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /> {t("Yazıya dön")}
      </Link>
      <div className="mt-8">
        <EntityView entityId={entityId} bookId={bookId} />
      </div>
    </main>
  );
}
