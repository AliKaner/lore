"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";
import { buttonDangerSolid, buttonQuiet, buttonSmall } from "@/lib/ui";

type Target =
  | { kind: "book"; id: Id<"books"> }
  | { kind: "chapter"; id: Id<"chapters"> }
  | { kind: "entity"; id: Id<"entities"> }
  | { kind: "list"; id: Id<"readingLists"> };

const WARNING: Record<Target["kind"], string> = {
  book: "Yazı çöp kutusuna taşınacak ve kimse göremeyecek. 30 gün içinde geri yükleyebilirsin; sonra kalıcı olarak silinir.",
  chapter: "Bu bölüm kalıcı olarak silinecek.",
  entity: "Kayıt, görselleri ve bağlantılarıyla birlikte bütün yazılardan çıkarılıp kalıcı olarak silinecek.",
  list: "Liste silinecek; içindeki kitaplar silinmez, yalnızca listeden çıkar.",
};

// Deleting is permanent, so it takes two clicks: the first only asks.
export default function DeleteButton({
  target,
  label,
  afterDelete,
  onDeleted,
}: {
  target: Target;
  label: string;
  afterDelete?: (result: { parentChapterId: Id<"chapters"> | null }) => string;
  onDeleted?: () => void;
}) {
  const removeBook = useMutation(api.books.remove);
  const removeChapter = useMutation(api.chapters.remove);
  const removeEntity = useMutation(api.entities.remove);
  const removeList = useMutation(api.readingLists.remove);
  const removeBranch = useMutation(api.chapters.removeWithContinuations);
  const router = useRouter();
  const showToast = useToast();
  const t = useT();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const following = useQuery(api.chapters.continuationCount, target.kind === "chapter" && asking ? { chapterId: target.id } : "skip");

  async function handleDelete() {
    setBusy(true);
    try {
      let parentChapterId: Id<"chapters"> | null = null;
      if (target.kind === "book") await removeBook({ bookId: target.id });
      else if (target.kind === "chapter") {
        ({ parentChapterId } = following
          ? await removeBranch({ chapterId: target.id })
          : await removeChapter({ chapterId: target.id }));
      } else if (target.kind === "entity") await removeEntity({ entityId: target.id });
      else await removeList({ listId: target.id });
      showToast(target.kind === "book" ? t("Çöp kutusuna taşındı.") : t("Silindi."), "success");
      if (onDeleted) onDeleted();
      else if (afterDelete) router.push(afterDelete({ parentChapterId }));
      else setAsking(false);
    } catch (err) {
      showToast(toastErrorMessage(err));
      setAsking(false);
    } finally {
      setBusy(false);
    }
  }

  if (!asking) {
    return (
      <button
        onClick={() => setAsking(true)}
        className="link-draw text-sm text-muted hover:text-red-700"
      >
        {label}
      </button>
    );
  }

  return (
    <div
      role="alertdialog"
      aria-label={label}
      className="menu-pop flex flex-wrap items-center gap-x-3 gap-y-3 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
    >
      <span className="flex-1 min-w-[12rem]">
        {following
          ? t("Bu bölüm ve devamındaki {n} bölüm (başkalarının yazdığı dallar dahil) kalıcı olarak silinecek.", { n: following })
          : t(WARNING[target.kind])}{target.kind !== "book" && <> {t("Geri alınamaz.")}</>}
      </span>
      <button
        onClick={() => void handleDelete()}
        disabled={busy || (target.kind === "chapter" && following === undefined)}
        autoFocus
        className={`${buttonDangerSolid} ${buttonSmall}`}
      >
        {busy ? t("Siliniyor…") : following ? t("Evet, hepsini sil") : target.kind === "book" ? t("Çöp kutusuna taşı") : t("Evet, sil")}
      </button>
      <button onClick={() => setAsking(false)} disabled={busy} className={`${buttonQuiet} ${buttonSmall}`}>
        {t("Vazgeç")}
      </button>
    </div>
  );
}
