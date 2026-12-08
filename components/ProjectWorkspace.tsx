"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  FilePlus2,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  GripVertical,
  Link2,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { ChapterEditor, ChapterReader, type ChapterEditorHandle } from "@/components/Editor";
import EmptyState from "@/components/EmptyState";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { landing, pathOf, visibleRows, zoneOf, type Landing, type TreeItem, type Zone } from "@/lib/projectTree";
import { buttonPrimary, buttonSecondary, iconButton, inputBase } from "@/lib/ui";

type DropMark = { rowId: string; zone: Zone } | { end: true };

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ---------- the tree ----------

function ProjectTree({
  bookId,
  items,
  selected,
  canWrite,
  onSelect,
}: {
  bookId: Id<"books">;
  items: TreeItem[];
  selected: string | null;
  canWrite: boolean;
  onSelect: (id: string) => void;
}) {
  const { t } = useI18n();
  const showToast = useToast();
  const create = useMutation(api.projects.create);
  const rename = useMutation(api.projects.rename);
  const remove = useMutation(api.projects.remove);
  const move = useMutation(api.projects.move);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [mark, setMark] = useState<DropMark | null>(null);
  const rows = useMemo(() => visibleRows(items, collapsed), [items, collapsed]);
  const byId = useMemo(() => new Map(items.map((item) => [item._id, item])), [items]);

  // New things go into the folder you are on (or next to the document you are on).
  function homeFolder(): string | null {
    const current = selected ? byId.get(selected) : undefined;
    if (!current) return null;
    return current.type === "folder" ? current._id : current.parentId;
  }

  async function add(type: "folder" | "doc", parentId: string | null = homeFolder()) {
    try {
      const id = await create({
        bookId,
        parentId: (parentId ?? undefined) as Id<"projectItems"> | undefined,
        type,
        title: type === "folder" ? t("Yeni klasör") : t("Başlıksız belge"),
      });
      if (parentId) setCollapsed((current) => new Set([...current].filter((folder) => folder !== parentId)));
      if (type === "doc") onSelect(id);
      else setRenaming(id);
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function commitRename(item: TreeItem, title: string) {
    setRenaming(null);
    const next = title.trim();
    if (!next || next === item.title) return;
    try {
      await rename({ itemId: item._id as Id<"projectItems">, title: next });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function drop(place: Landing) {
    if (!dragId) return;
    const itemId = dragId as Id<"projectItems">;
    setDragId(null);
    setMark(null);
    try {
      await move({
        itemId,
        parentId: place.parentId as Id<"projectItems"> | null,
        beforeId: place.beforeId as Id<"projectItems"> | undefined,
      });
      if (place.parentId) setCollapsed((current) => new Set([...current].filter((folder) => folder !== place.parentId)));
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function confirmRemove(item: TreeItem) {
    if (confirming !== item._id) {
      setConfirming(item._id);
      setTimeout(() => setConfirming((current) => (current === item._id ? null : current)), 3500);
      return;
    }
    setConfirming(null);
    try {
      await remove({ itemId: item._id as Id<"projectItems"> });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  const small = "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-accent-soft hover:text-foreground";

  return (
    <div className="flex min-h-0 flex-col">
      {canWrite && (
        <div className="mb-3 flex items-center gap-2">
          <button type="button" onClick={() => void add("doc")} className={`${buttonSecondary} !h-8 flex-1 !px-3 text-xs`}>
            <FilePlus2 aria-hidden="true" className="h-3.5 w-3.5" /> {t("Belge")}
          </button>
          <button type="button" onClick={() => void add("folder")} className={`${buttonSecondary} !h-8 flex-1 !px-3 text-xs`}>
            <FolderPlus aria-hidden="true" className="h-3.5 w-3.5" /> {t("Klasör")}
          </button>
        </div>
      )}
      <ul
        role="tree"
        aria-label={t("Klasörler")}
        className="min-h-24 flex-1 overflow-y-auto pb-6"
        onDragOver={(event) => {
          if (!dragId) return;
          event.preventDefault();
          setMark((current) => (current && "rowId" in current ? current : { end: true }));
        }}
        onDrop={(event) => {
          event.preventDefault();
          if (mark && "end" in mark) void drop({ parentId: null });
        }}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMark(null);
        }}
      >
        {rows.map(({ item, depth }) => {
          const isFolder = item.type === "folder";
          const open = isFolder && !collapsed.has(item._id);
          const active = selected === item._id;
          const marked = mark && "rowId" in mark && mark.rowId === item._id ? mark.zone : null;
          const empty = isFolder && !items.some((child) => child.parentId === item._id);
          return (
            <li
              key={item._id}
              role="treeitem"
              aria-expanded={isFolder ? open : undefined}
              aria-selected={active}
              draggable={canWrite && renaming !== item._id}
              onDragStart={(event) => {
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", item.title);
                setDragId(item._id);
              }}
              onDragEnd={() => {
                setDragId(null);
                setMark(null);
              }}
              onDragOver={(event) => {
                if (!dragId) return;
                const rect = event.currentTarget.getBoundingClientRect();
                const zone = zoneOf(event.clientY - rect.top, rect.height, isFolder);
                if (!landing(items, dragId, item, zone)) return;
                event.preventDefault();
                event.stopPropagation();
                setMark((current) => (current && "rowId" in current && current.rowId === item._id && current.zone === zone ? current : { rowId: item._id, zone }));
              }}
              onDrop={(event) => {
                if (!dragId || !marked) return;
                event.preventDefault();
                event.stopPropagation();
                const place = landing(items, dragId, item, marked);
                if (place) void drop(place);
              }}
              className={`group/row relative ${dragId === item._id ? "opacity-40" : ""}`}
            >
              {marked === "before" && <span aria-hidden="true" className="pointer-events-none absolute inset-x-1 top-0 z-10 h-0.5 rounded bg-caramel" />}
              {marked === "after" && <span aria-hidden="true" className="pointer-events-none absolute inset-x-1 bottom-0 z-10 h-0.5 rounded bg-caramel" />}
              <div
                style={{ paddingLeft: `${0.25 + depth * 1.1}rem` }}
                className={`flex items-center gap-1 rounded-lg py-0.5 pr-1 transition-colors ${
                  marked === "into" ? "bg-caramel-soft ring-1 ring-caramel" : active ? "bg-accent-soft/80" : "hover:bg-accent-soft/50"
                }`}
              >
                {canWrite && <GripVertical aria-hidden="true" className="h-3.5 w-3.5 shrink-0 cursor-grab text-muted/50 opacity-0 transition-opacity group-hover/row:opacity-100" />}
                {isFolder ? (
                  <button
                    type="button"
                    aria-label={open ? t("Klasörü kapat") : t("Klasörü aç")}
                    onClick={() => setCollapsed((current) => (open ? new Set([...current, item._id]) : new Set([...current].filter((id) => id !== item._id))))}
                    className="inline-flex h-7 w-5 shrink-0 items-center justify-center text-muted"
                  >
                    {open ? <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" /> : <ChevronRight aria-hidden="true" className="h-3.5 w-3.5" />}
                  </button>
                ) : (
                  <span className="w-5 shrink-0" />
                )}
                {renaming === item._id ? (
                  <input
                    autoFocus
                    defaultValue={item.title}
                    maxLength={160}
                    aria-label={t("Ad")}
                    onFocus={(event) => event.currentTarget.select()}
                    onBlur={(event) => void commitRename(item, event.currentTarget.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.currentTarget.blur();
                      else if (event.key === "Escape") setRenaming(null);
                    }}
                    className="h-7 min-w-0 flex-1 rounded-md border border-accent bg-surface px-2 text-sm outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => (isFolder ? setCollapsed((current) => (open ? new Set([...current, item._id]) : new Set([...current].filter((id) => id !== item._id)))) : onSelect(item._id))}
                    onDoubleClick={() => canWrite && setRenaming(item._id)}
                    className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-sm"
                  >
                    {isFolder ? (
                      open ? <FolderOpen aria-hidden="true" className="h-4 w-4 shrink-0 text-caramel" /> : <Folder aria-hidden="true" className="h-4 w-4 shrink-0 text-caramel" />
                    ) : (
                      <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
                    )}
                    <span className={`truncate ${active ? "font-medium text-foreground" : ""}`}>{item.title || t("Başlıksız belge")}</span>
                  </button>
                )}
                {canWrite && renaming !== item._id && (
                  <span className="flex shrink-0 items-center opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 [@media(hover:none)]:opacity-100">
                    {isFolder && (
                      <>
                        <button type="button" title={t("Buraya belge ekle")} aria-label={t("Buraya belge ekle")} onClick={() => void add("doc", item._id)} className={small}>
                          <FilePlus2 aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" title={t("Buraya klasör ekle")} aria-label={t("Buraya klasör ekle")} onClick={() => void add("folder", item._id)} className={small}>
                          <FolderPlus aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    <button type="button" title={t("Adını değiştir")} aria-label={t("Adını değiştir")} onClick={() => setRenaming(item._id)} className={small}>
                      <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title={isFolder && !empty ? t("Klasörü ve içindekileri sil") : t("Sil")}
                      aria-label={t("Sil")}
                      onClick={() => void confirmRemove(item)}
                      className={`${small} ${confirming === item._id ? "!bg-red-700 !text-white" : "hover:!text-red-700"}`}
                    >
                      {confirming === item._id ? <span className="px-1 text-[11px] font-medium">{t("Sil?")}</span> : <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />}
                    </button>
                  </span>
                )}
              </div>
              {open && empty && (
                <p style={{ paddingLeft: `${1.9 + (depth + 1) * 1.1}rem` }} className="py-1 text-xs text-muted">
                  {t("Boş klasör")}
                </p>
              )}
            </li>
          );
        })}
        {mark && "end" in mark && <li aria-hidden="true" className="mx-1 mt-1 h-0.5 rounded bg-caramel" />}
      </ul>
    </div>
  );
}

// ---------- picking a document to link to ----------

function LinkPicker({ items, currentId, onPick, onClose }: { items: TreeItem[]; currentId: string; onPick: (item: TreeItem) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const query = text.trim().toLocaleLowerCase();
  const docs = items.filter((item) => item.type === "doc" && item._id !== currentId && item.title.toLocaleLowerCase().includes(query));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-ink/30 px-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={t("Belgeye bağla")} className="menu-pop w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="font-display text-2xl">{t("Belgeye bağla")}</h2>
          <button type="button" onClick={onClose} aria-label={t("Kapat")} className={`${iconButton} -mr-2`}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="p-4">
          <input
            autoFocus
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && docs[0]) onPick(docs[0]);
            }}
            placeholder={t("Belge ara…")}
            aria-label={t("Belge ara…")}
            className={inputBase}
          />
          <ul className="mt-3 max-h-72 overflow-y-auto">
            {docs.map((item) => (
              <li key={item._id}>
                <button type="button" onClick={() => onPick(item)} className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-accent-soft/60">
                  <FileText aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{item.title}</span>
                    {pathOf(items, item._id) && <span className="block truncate text-xs text-muted">{pathOf(items, item._id)}</span>}
                  </span>
                </button>
              </li>
            ))}
            {docs.length === 0 && <li className="px-2.5 py-3 text-sm text-muted">{t("Bağlanacak başka belge yok.")}</li>}
          </ul>
        </div>
      </div>
    </div>
  );
}

// ---------- one document ----------

function DocPane({
  itemId,
  items,
  language,
  onOpen,
}: {
  itemId: Id<"projectItems">;
  items: TreeItem[];
  language: "tr" | "en";
  onOpen: (id: string) => void;
}) {
  const { t } = useI18n();
  const showToast = useToast();
  const doc = useQuery(api.projects.get, { itemId });
  const save = useMutation(api.projects.saveContent);
  const rename = useMutation(api.projects.rename);
  const editor = useRef<ChapterEditorHandle>(null);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [status, setStatus] = useState<"saved" | "saving" | "error">("saved");
  const [picking, setPicking] = useState(false);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const content = pending.current;
    if (content === null) return;
    pending.current = null;
    try {
      await save({ itemId, content });
      setStatus(pending.current === null ? "saved" : "saving");
    } catch (err) {
      pending.current = pending.current ?? content;
      setStatus("error");
      showToast(toastErrorMessage(err));
    }
  }, [itemId, save, showToast]);

  const onChange = useCallback(
    (json: string) => {
      pending.current = json;
      setStatus("saving");
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 800);
    },
    [flush],
  );

  // Whatever is still waiting goes out when you switch documents or leave.
  useEffect(() => {
    const leave = () => void flush();
    window.addEventListener("beforeunload", leave);
    return () => {
      window.removeEventListener("beforeunload", leave);
      void flush();
    };
  }, [flush]);

  if (doc === undefined) return <p className="py-10 text-sm text-muted">{t("Yükleniyor…")}</p>;
  if (doc === null) return <p className="py-10 text-sm text-muted">{t("Bu belge bulunamadı.")}</p>;

  const known = new Set(items.map((item) => item._id));
  // A link in the text jumps to its document; one whose document is gone says so.
  function followLink(event: React.MouseEvent) {
    const anchor = (event.target as HTMLElement).closest?.("a[href^='#doc-']");
    if (!anchor) return;
    event.preventDefault();
    event.stopPropagation();
    const id = anchor.getAttribute("href")?.slice(5) ?? "";
    if (known.has(id)) onOpen(id);
    else showToast(t("Bu bağlantının gittiği belge silinmiş."));
  }

  const chip = "inline-flex max-w-full items-center gap-1.5 truncate rounded-lg border border-border bg-surface px-2.5 py-1 text-sm transition-colors hover:border-accent hover:text-accent";
  return (
    <div>
      <div className="flex items-start gap-3">
        <input
          key={doc._id + doc.title}
          defaultValue={doc.title}
          readOnly={!doc.canWrite}
          maxLength={160}
          aria-label={t("Belgenin adı")}
          placeholder={t("Belgenin adı")}
          onBlur={(event) => {
            const next = event.currentTarget.value.trim();
            if (doc.canWrite && next && next !== doc.title) rename({ itemId, title: next }).catch((err) => showToast(toastErrorMessage(err)));
          }}
          onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
          className="min-w-0 flex-1 bg-transparent font-display text-3xl leading-tight outline-none placeholder:text-muted sm:text-4xl"
        />
        {doc.canWrite && (
          <button type="button" onClick={() => setPicking(true)} className={`${buttonSecondary} !h-8 shrink-0 !px-3 text-xs`}>
            <Link2 aria-hidden="true" className="h-3.5 w-3.5" /> {t("Belgeye bağla")}
          </button>
        )}
      </div>
      <p className="mt-1 flex items-center gap-3 text-xs text-muted">
        <span className="tabular-nums">{t("{n} kelime", { n: doc.words })}</span>
        {doc.canWrite && (
          <span aria-live="polite">{status === "saving" ? t("Kaydediliyor…") : status === "error" ? t("Kaydedilemedi") : t("Kaydedildi")}</span>
        )}
      </p>

      <div onClickCapture={followLink} className="mt-6 [&_a]:cursor-pointer [&_a]:text-accent [&_a]:underline [&_a]:decoration-dotted [&_a]:underline-offset-4">
        {doc.canWrite ? (
          <ChapterEditor ref={editor} key={doc._id} content={doc.content} onChange={onChange} placeholder={t("Yazmaya başla…")} lang={language} />
        ) : (
          <ChapterReader content={doc.content} />
        )}
      </div>

      {(doc.links.length > 0 || doc.backlinks.length > 0) && (
        <div className="mt-10 grid gap-6 border-t border-border pt-6 sm:grid-cols-2">
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">{t("Bağlandığı belgeler")}</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {doc.links.map((link) => (
                <li key={link._id} className="max-w-full">
                  <button type="button" onClick={() => onOpen(link._id)} className={chip}>
                    <Link2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{link.title}</span>
                  </button>
                </li>
              ))}
              {doc.links.length === 0 && <li className="text-sm text-muted">—</li>}
            </ul>
          </section>
          <section>
            <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">{t("Bu belgeye bağlananlar")}</h3>
            <ul className="mt-2 flex flex-wrap gap-2">
              {doc.backlinks.map((link) => (
                <li key={link._id} className="max-w-full">
                  <button type="button" onClick={() => onOpen(link._id)} className={chip}>
                    <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{link.title}</span>
                  </button>
                </li>
              ))}
              {doc.backlinks.length === 0 && <li className="text-sm text-muted">—</li>}
            </ul>
          </section>
        </div>
      )}

      {picking && (
        <LinkPicker
          items={items}
          currentId={itemId}
          onClose={() => setPicking(false)}
          onPick={(item) => {
            setPicking(false);
            editor.current?.insertAtCursor(`<a href="#doc-${item._id}">${escapeHtml(item.title)}</a> `);
          }}
        />
      )}
    </div>
  );
}

// ---------- the workspace ----------

function Workspace({ book, canWrite }: { book: Doc<"books">; canWrite: boolean }) {
  const { t, locale } = useI18n();
  const showToast = useToast();
  const tree = useQuery(api.projects.tree, { bookId: book._id });
  const create = useMutation(api.projects.create);
  const updateBook = useMutation(api.books.update);
  const router = useRouter();
  const pathname = usePathname();
  const items = useMemo<TreeItem[]>(() => tree ?? [], [tree]);

  // The address names the open document, so a reload (or a copied address) comes back to it.
  const selected = useSearchParams().get("doc");
  const open = useCallback(
    (id: string | null) => router.replace(id ? `${pathname}?doc=${encodeURIComponent(id)}` : pathname, { scroll: false }),
    [router, pathname],
  );
  // One that was deleted (here or elsewhere) simply isn't found any more.
  const current = selected ? items.find((item) => item._id === selected && item.type === "doc") : undefined;

  const wordCount = items.reduce((sum, item) => sum + item.words, 0);
  const language = (book.language ?? locale) === "en" ? "en" : "tr";

  async function firstDoc() {
    try {
      open(await create({ bookId: book._id, type: "doc", title: t("Başlıksız belge") }));
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:px-10">
      <Link href="/my-writing" className="link-draw inline-flex items-center gap-1.5 text-sm text-muted hover:text-foreground">
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /> {t("Yazılarım")}
      </Link>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-sapphire">{t("Proje")}</p>
          <input
            key={book.title}
            defaultValue={book.title}
            readOnly={!canWrite}
            maxLength={160}
            aria-label={t("Projenin adı")}
            onBlur={(event) => {
              const next = event.currentTarget.value.trim();
              if (canWrite && next && next !== book.title) updateBook({ bookId: book._id, title: next }).catch((err) => showToast(toastErrorMessage(err)));
            }}
            onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            className="mt-1 w-full min-w-0 bg-transparent font-display text-4xl leading-tight outline-none sm:text-5xl"
          />
        </div>
        <p className="text-sm tabular-nums text-muted">
          {t("{n} belge", { n: items.filter((item) => item.type === "doc").length })} · {t("{n} kelime", { n: wordCount })}
        </p>
      </div>

      <div className="mt-8 grid gap-8 md:grid-cols-[17rem_minmax(0,1fr)] lg:grid-cols-[19rem_minmax(0,1fr)]">
        <aside className="md:sticky md:top-6 md:max-h-[calc(100dvh-3rem)] md:self-start md:overflow-y-auto">
          {tree === undefined ? (
            <p className="text-sm text-muted">{t("Yükleniyor…")}</p>
          ) : tree === null ? (
            <p className="text-sm text-muted">{t("Bu proje bulunamadı.")}</p>
          ) : (
            <ProjectTree bookId={book._id} items={items} selected={selected} canWrite={canWrite} onSelect={open} />
          )}
        </aside>
        <section className="min-w-0">
          {tree === undefined ? null : current ? (
            <DocPane key={current._id} itemId={current._id as Id<"projectItems">} items={items} language={language} onOpen={open} />
          ) : items.length === 0 ? (
            <EmptyState
              art="blank"
              compact
              title={t("Projen boş")}
              actions={
                canWrite ? (
                  <button type="button" onClick={() => void firstDoc()} className={buttonPrimary}>
                    {t("İlk belgeyi ekle")}
                  </button>
                ) : undefined
              }
            >
              {t("Klasörler aç, içlerine belgeler ekle; belgeleri birbirine bağla.")}
            </EmptyState>
          ) : (
            <EmptyState art="blank" compact title={t("Soldan bir belge seç")}>
              {t("Ya da yeni bir belge ekle; sürükleyerek klasörlere taşıyabilirsin.")}
            </EmptyState>
          )}
        </section>
      </div>
    </main>
  );
}

export default function ProjectWorkspace(props: { book: Doc<"books">; canWrite: boolean }) {
  return (
    <Suspense fallback={null}>
      <Workspace {...props} />
    </Suspense>
  );
}
