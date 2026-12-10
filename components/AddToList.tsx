"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery } from "convex/react";
import { BookmarkPlus, Lock, Plus } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { MAX_TITLE } from "@/convex/readingListLimits";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";
import { usePopupPosition } from "@/lib/popupPosition";
import { buttonPrimary, buttonSmall, inputBase, pillActive, pillInactive } from "@/lib/ui";

// "Add to list": a checklist of my reading lists for one writing, with a
// field to start a new list on the spot (private until its owner opens it).
export default function AddToList({ bookId }: { bookId: Id<"books"> }) {
  const lists = useQuery(api.readingLists.listsContaining, { bookId });
  const addBook = useMutation(api.readingLists.addBook);
  const removeBook = useMutation(api.readingLists.removeBook);
  const createList = useMutation(api.readingLists.create);
  const showToast = useToast();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const position = usePopupPosition(boxRef, open, 320);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function toggle(listId: Id<"readingLists">, contains: boolean) {
    try {
      if (contains) {
        await removeBook({ listId, bookId });
        showToast(t("Listeden çıkarıldı."), "success");
      } else {
        await addBook({ listId, bookId });
        showToast(t("Listeye eklendi."), "success");
      }
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    try {
      const listId = await createList({ title, visibility: "private" });
      await addBook({ listId, bookId });
      setTitle("");
      showToast(t("Listeye eklendi."), "success");
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div ref={boxRef} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className={open ? pillActive : pillInactive}>
        <BookmarkPlus aria-hidden="true" className="h-3.5 w-3.5" />
        {t("Listeye ekle")}
      </button>
      {open &&
        createPortal(
          <>
            <button type="button" aria-label={t("Kapat")} className="fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />
            <div
              role="dialog"
              aria-label={t("Okuma listelerim")}
              className="menu-pop fixed z-50 overflow-y-auto rounded-2xl border border-border bg-surface p-2 shadow-[0_24px_60px_-28px_rgba(15,25,57,0.45)]"
              style={{ ...position, transformOrigin: "100% 0" }}
            >
              <p className="px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Okuma listelerim")}</p>
              {lists === undefined ? (
                <p className="px-2 py-2 text-xs text-muted">{t("Yükleniyor…")}</p>
              ) : lists.length === 0 ? (
                <p className="px-2 py-2 text-xs leading-snug text-muted">{t("Henüz listen yok. Aşağıdan ilkini oluştur.")}</p>
              ) : (
                <ul className="flex flex-col">
                  {lists.map((list) => (
                    <li key={list._id}>
                      <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 text-sm hover:bg-accent-soft/50">
                        <input
                          type="checkbox"
                          checked={list.contains}
                          onChange={() => void toggle(list._id, list.contains)}
                          className="accent-[var(--caramel)]"
                        />
                        <span className="min-w-0 flex-1 truncate">{list.title}</span>
                        {list.visibility === "private" && <Lock aria-label={t("Gizli")} className="h-3.5 w-3.5 shrink-0 text-muted" />}
                      </label>
                    </li>
                  ))}
                </ul>
              )}
              <form onSubmit={(event) => void handleCreate(event)} className="mt-1 flex items-center gap-2 border-t border-border px-1 pt-2">
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={MAX_TITLE}
                  placeholder={t("Yeni liste")}
                  aria-label={t("Yeni liste")}
                  className={`${inputBase} !min-h-8 min-w-0 flex-1`}
                />
                <button type="submit" disabled={busy || !title.trim()} aria-label={t("Liste oluştur")} className={`${buttonPrimary} ${buttonSmall} !px-2.5`}>
                  <Plus aria-hidden="true" />
                </button>
              </form>
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
