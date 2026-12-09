"use client";

import { use } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import type { Id } from "@/convex/_generated/dataModel";
import EntityEditor from "@/components/entity/EntityEditor";
import { useT } from "@/lib/i18n";
import { pageWide, pageY } from "@/lib/ui";

export default function EntityPage({ params }: { params: Promise<{ entityId: Id<"entities"> }> }) {
  const { entityId } = use(params);
  const router = useRouter();
  const t = useT();
  return (
    <main className={`${pageWide} ${pageY}`}>
      <Link href="/world" className="link-draw inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /> {t("Evrenin")}
      </Link>
      <div className="mt-8">
        <EntityEditor
          entityId={entityId}
          onOpenEntity={(id) => router.push(`/world/${id}`)}
          afterDelete={() => "/world"}
        />
      </div>
    </main>
  );
}
