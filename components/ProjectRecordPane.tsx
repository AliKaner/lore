"use client";

import { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { DocLinks } from "@/components/ProjectDocPane";
import ProjectEventForm from "@/components/ProjectEventForm";
import EntityEditor from "@/components/entity/EntityEditor";
import EntityView from "@/components/entity/EntityView";
import { originFor, rememberOrigin, targetOfEntity } from "@/lib/docLink";
import { useI18n } from "@/lib/i18n";
import { pathOf, type TreeItem } from "@/lib/projectTree";
import { buttonSecondary } from "@/lib/ui";

// A project document that is a real record, not text: a character, place,
// creature… of the writing's world (edited with the world's own form), or a
// timeline event.
export default function RecordPane({
  itemId,
  bookId,
  items,
  onOpen,
  onOpenEntity,
}: {
  itemId: Id<"projectItems">;
  bookId: Id<"books">;
  items: TreeItem[];
  onOpen: (id: string) => void;
  // A name in the form that leads to an entry of the world with no document in this project.
  onOpenEntity: (id: Id<"entities">) => void;
}) {
  const { t } = useI18n();
  const doc = useQuery(api.projects.get, { itemId });
  // Where a link in a text brought the reader from; the way back is offered until they go elsewhere.
  const [back] = useState(() => originFor(itemId));
  useEffect(() => () => rememberOrigin(null), []);
  if (doc === undefined) return <p className="py-10 text-sm text-muted">{t("Yükleniyor…")}</p>;
  if (doc === null) return <p className="py-10 text-sm text-muted">{t("Bu belge bulunamadı.")}</p>;
  const where = pathOf(items, doc._id);
  const origin = back ? items.find((item) => item._id === back.from) : undefined;

  // An entry that has a document here opens as that document, the others in the world panel.
  function openEntity(id: Id<"entities">) {
    const target = targetOfEntity(id, items);
    if (target.type === "entity") return onOpenEntity(id);
    rememberOrigin({ from: itemId, title: doc?.title ?? "", to: target.id });
    onOpen(target.id);
  }

  return (
    <div>
      {(origin || where) && (
        <div className="mx-auto mb-4 flex max-w-3xl items-center gap-3">
          {origin && (
            <button type="button" onClick={() => onOpen(origin._id)} className={`${buttonSecondary} !h-8 max-w-[60%] shrink-0 !px-3 text-xs`}>
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t("Geri: {title}", { title: origin.title || t("Başlıksız belge") })}</span>
            </button>
          )}
          {where && <p className="min-w-0 flex-1 truncate text-[11px] font-semibold uppercase tracking-[0.16em] text-sapphire">{where}</p>}
        </div>
      )}
      {doc.entityId ? (
        doc.recordEditable ? (
          <div className="mx-auto max-w-3xl">
            <EntityEditor key={doc.entityId} entityId={doc.entityId} bookId={bookId} compact onOpenEntity={openEntity} />
          </div>
        ) : (
          <div className="mx-auto max-w-3xl">
            <EntityView key={doc.entityId} entityId={doc.entityId} bookId={bookId} />
          </div>
        )
      ) : doc.event ? (
        <ProjectEventForm event={doc.event} canEdit={doc.recordEditable} />
      ) : (
        <p className="py-10 text-sm text-muted">{t("Bu belge bulunamadı.")}</p>
      )}
      <DocLinks doc={doc} onOpen={onOpen} />
    </div>
  );
}
