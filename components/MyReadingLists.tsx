"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Plus } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import DeleteButton from "@/components/DeleteButton";
import Loading from "@/components/Loading";
import ReadingListCard from "@/components/ReadingListCard";
import ReadingListForm, { type ListValues } from "@/components/ReadingListForm";
import { useT } from "@/lib/i18n";
import { buttonQuiet, buttonSecondary, buttonSmall, card, cardList, groupGap } from "@/lib/ui";

// The reader's own reading lists on the library page: start one, rename it,
// change who may open it, delete it.
export default function MyReadingLists() {
  const lists = useQuery(api.readingLists.mine);
  const createList = useMutation(api.readingLists.create);
  const updateList = useMutation(api.readingLists.update);
  const [editing, setEditing] = useState<Id<"readingLists"> | "new" | null>(null);
  const t = useT();

  return (
    <section className={groupGap} aria-labelledby="my-lists">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 id="my-lists" className="font-display text-2xl">
          {t("Listelerim")}
        </h2>
        {editing !== "new" && (
          <button type="button" onClick={() => setEditing("new")} className={`${buttonSecondary} ${buttonSmall}`}>
            <Plus aria-hidden="true" /> {t("Yeni liste")}
          </button>
        )}
      </div>

      {editing === "new" && (
        <div className="mb-3">
          <ReadingListForm
            initial={{ title: "", description: "", visibility: "private" }}
            submitLabel={t("Oluştur")}
            onCancel={() => setEditing(null)}
            onSubmit={async (values) => {
              await createList(values);
              setEditing(null);
            }}
          />
        </div>
      )}

      {lists === undefined ? (
        <Loading />
      ) : lists.length === 0 ? (
        editing !== "new" && (
          <p className="menu-pop text-sm text-muted">
            {t("Henüz bir listen yok. Kitapları listelerde toplayıp bağlantıyla paylaşabilirsin.")}
          </p>
        )
      ) : (
        <ul data-stagger className={cardList}>
          {lists.map((list) => (
            <li key={list._id}>
              {editing === list._id ? (
                <ReadingListForm
                  initial={{ title: list.title, description: list.description ?? "", visibility: list.visibility }}
                  submitLabel={t("Kaydet")}
                  onCancel={() => setEditing(null)}
                  onSubmit={async (values: ListValues) => {
                    await updateList({ listId: list._id, ...values });
                    setEditing(null);
                  }}
                />
              ) : (
                <div className={`${card} lift flex flex-wrap items-center justify-between gap-x-4 gap-y-3`}>
                  <ReadingListCard list={list} />
                  <div className="flex items-center gap-1">
                    <button type="button" onClick={() => setEditing(list._id)} className={`${buttonQuiet} ${buttonSmall}`}>
                      {t("Düzenle")}
                    </button>
                    <DeleteButton target={{ kind: "list", id: list._id }} label={t("Sil")} />
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
