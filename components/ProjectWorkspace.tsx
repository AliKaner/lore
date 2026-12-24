"use client";

import { Suspense, useCallback, useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from "react";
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
  LayoutTemplate,
  Palette,
  Pencil,
  Trash2,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import DocPane from "@/components/ProjectDocPane";
import ProjectMap from "@/components/ProjectMap";
import { setDocTitles } from "@/lib/docLink";
import { useWritingLook } from "@/lib/writingLook";
import EntityDrawer from "@/components/entity/EntityDrawer";
import SideBoards, { useBoardsHidden } from "@/components/SideBoards";
import { PresetDialog, StyleDialog, type StylePatch } from "@/components/ProjectStyleDialog";
import { useRecordInfo } from "@/components/ProjectIcon";
import { RecordGlyph, RecordMenu, RecordNameForm } from "@/components/ProjectRecordMenu";
import RecordPane from "@/components/ProjectRecordPane";
import ProjectFolderPanel from "@/components/ProjectFolderPanel";
import BookTextSearch from "@/components/BookTextSearch";
import EmptyState from "@/components/EmptyState";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { PRESET_INFO, colorHex, iconFor, presetOf, templateHtml } from "@/lib/projectStyle";
import { recordOfPreset, type ProjectPreset, type ProjectRecord } from "@/convex/projectStyle";
import type { SheetSystem } from "@/convex/characterSheets";
import { landing, visibleRows, zoneOf, type Landing, type TreeItem, type Zone } from "@/lib/projectTree";
import { buttonPrimary, buttonSecondary, pageWide } from "@/lib/ui";

const BOARD_WIDTH = 288;
// The widgets sit in a column of their own from this width up.
const BOARDS_FROM = 1280;

// The folders panel (open, dock side, width), kept on this device.
const TREE_KEY = "booktion:proje:klasorler";
const TREE_MIN = 224;
const TREE_MAX = 448;
const TREE_DEFAULT = 288;
type TreePanel = { open: boolean; side: "left" | "right"; width: number };
const TREE_FALLBACK: TreePanel = { open: true, side: "left", width: TREE_DEFAULT };
const clampTree = (width: number) => Math.min(TREE_MAX, Math.max(TREE_MIN, Math.round(width)));
export function parseTree(raw: string | null): TreePanel {
  if (!raw) return TREE_FALLBACK;
  try {
    const saved: unknown = JSON.parse(raw);
    if (typeof saved !== "object" || saved === null) return TREE_FALLBACK;
    const { open, side, width } = saved as Record<string, unknown>;
    return {
      open: typeof open === "boolean" ? open : true,
      side: side === "right" ? "right" : "left",
      width: typeof width === "number" && Number.isFinite(width) ? clampTree(width) : TREE_DEFAULT,
    };
  } catch {
    return TREE_FALLBACK;
  }
}
const treeListeners = new Set<() => void>();
function readTreeRaw() {
  try {
    return window.localStorage.getItem(TREE_KEY);
  } catch {
    return null;
  }
}
function useTreePanel() {
  const raw = useSyncExternalStore(
    (listener) => {
      treeListeners.add(listener);
      return () => treeListeners.delete(listener);
    },
    readTreeRaw,
    () => null,
  );
  const panel = useMemo(() => parseTree(raw), [raw]);
  const set = useCallback(
    (patch: Partial<TreePanel>) => {
      try {
        window.localStorage.setItem(TREE_KEY, JSON.stringify({ ...parseTree(readTreeRaw()), ...patch }));
      } catch {}
      for (const listener of treeListeners) listener();
    },
    [],
  );
  return [panel, set] as const;
}

function subscribeResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}
function useViewportWidth() {
  return useSyncExternalStore(subscribeResize, () => window.innerWidth, () => 1280);
}

type DropMark = { rowId: string; zone: Zone } | { end: true };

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
  const style = useMutation(api.projects.style);
  const [styling, setStyling] = useState<string | null>(null);
  const [presetOpen, setPresetOpen] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [mark, setMark] = useState<DropMark | null>(null);
  const [naming, setNaming] = useState<{ record: ProjectRecord; parentId: string | null } | null>(null);
  const recordInfo = useRecordInfo();
  const rows = useMemo(() => visibleRows(items, collapsed), [items, collapsed]);
  const byId = useMemo(() => new Map(items.map((item) => [item._id, item])), [items]);

  // The folder last clicked in the tree; opening a document clears it.
  const [pickedFolder, setPickedFolder] = useState<string | null>(null);
  const [lastSelected, setLastSelected] = useState(selected);
  if (lastSelected !== selected) {
    setLastSelected(selected);
    setPickedFolder(null);
  }

  // New things go into the folder you clicked last, else next to the document
  // you are on.
  function homeFolder(): string | null {
    if (pickedFolder && byId.get(pickedFolder)?.type === "folder") return pickedFolder;
    const current = selected ? byId.get(selected) : undefined;
    if (!current) return null;
    return current.type === "folder" ? current._id : current.parentId;
  }

  // Asks for the name of a new record; it goes in `parentId` (a folder, or the top).
  function startNaming(record: ProjectRecord, parentId: string | null) {
    if (parentId) setCollapsed((current) => new Set([...current].filter((folder) => folder !== parentId)));
    setNaming({ record, parentId });
  }

  async function addRecord(record: ProjectRecord, parentId: string | null, name: string, sheet?: SheetSystem) {
    try {
      const id = await create({ bookId, parentId: (parentId ?? undefined) as Id<"projectItems"> | undefined, type: "doc", title: name, record, sheet });
      setNaming(null);
      onSelect(id);
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  const nameForm = (indent: string) =>
    naming && <RecordNameForm record={naming.record} indent={indent} onSubmit={(name, sheet) => addRecord(naming.record, naming.parentId, name, sheet)} onCancel={() => setNaming(null)} />;

  // A document in a folder of a record kind is that record (it only asks for a
  // name); in a research or ideas folder it starts with that kind's headings.
  async function add(type: "folder" | "doc", parentId: string | null = homeFolder(), preset?: ProjectPreset) {
    const kind = type === "doc" ? presetOf(items, parentId) : null;
    const record = kind ? recordOfPreset(kind) : null;
    if (record) {
      startNaming(record, parentId);
      return;
    }
    try {
      const info = preset ? PRESET_INFO[preset] : null;
      const id = await create({
        bookId,
        parentId: (parentId ?? undefined) as Id<"projectItems"> | undefined,
        type,
        title: info ? t(info.label) : type === "folder" ? t("Yeni klasör") : t("Başlıksız belge"),
        content: kind ? templateHtml(kind, t) : undefined,
        ...(preset && info ? { preset, icon: info.icon, color: info.color } : {}),
      });
      if (parentId) setCollapsed((current) => new Set([...current].filter((folder) => folder !== parentId)));
      if (type === "doc") onSelect(id);
      else if (!preset) setRenaming(id);
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function restyle(itemId: string, patch: StylePatch) {
    try {
      await style({ itemId: itemId as Id<"projectItems">, ...patch });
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
        <div className="mb-3 flex flex-col gap-2">
          <RecordMenu onPick={(record) => startNaming(record, homeFolder())} />
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void add("doc")} className={`${buttonSecondary} !h-8 flex-1 !px-3 text-xs`}>
              <FilePlus2 aria-hidden="true" className="h-3.5 w-3.5" /> {t("Belge")}
            </button>
            <button type="button" onClick={() => void add("folder")} className={`${buttonSecondary} !h-8 flex-1 !px-3 text-xs`}>
              <FolderPlus aria-hidden="true" className="h-3.5 w-3.5" /> {t("Klasör")}
            </button>
            <button
              type="button"
              onClick={() => setPresetOpen(true)}
              title={t("Hazır klasör: karakter, yer, olay…")}
              aria-label={t("Hazır klasör: karakter, yer, olay…")}
              className={`${buttonSecondary} !h-8 shrink-0 !px-2.5`}
            >
              <LayoutTemplate aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
      {naming?.parentId === null && nameForm("0.25rem")}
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
          const active = selected === item._id || (isFolder && pickedFolder === item._id);
          const marked = mark && "rowId" in mark && mark.rowId === item._id ? mark.zone : null;
          const empty = isFolder && !items.some((child) => child.parentId === item._id);
          const tint = colorHex(item.color);
          const Custom = iconFor(item.icon);
          const iconClass = "h-4 w-4 shrink-0";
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
                style={{ paddingLeft: `${0.5 + depth * 0.9}rem`, ...(tint && !marked && !active ? { backgroundColor: `${tint}14` } : null) }}
                className={`relative flex items-center gap-1 rounded-lg py-0.5 pr-1 transition-colors ${
                  marked === "into" ? "bg-caramel-soft ring-1 ring-caramel" : active ? "bg-accent-soft/80" : "hover:bg-accent-soft/50"
                }`}
              >
                {canWrite && <GripVertical aria-hidden="true" className="absolute left-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 cursor-grab text-muted/50 opacity-0 transition-opacity group-hover/row:opacity-100" />}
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
                    onClick={() => {
                      if (!isFolder) return onSelect(item._id);
                      // A folder name opens it and makes it where "New entry" and "Document" add to.
                      setPickedFolder(item._id);
                      setCollapsed((current) => (open && pickedFolder === item._id ? new Set([...current, item._id]) : new Set([...current].filter((id) => id !== item._id))));
                    }}
                    onDoubleClick={() => canWrite && setRenaming(item._id)}
                    className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-sm"
                  >
                    {Custom ? (
                      <Custom aria-hidden="true" className={iconClass} style={{ color: tint ?? undefined }} />
                    ) : item.record ? (
                      <RecordGlyph record={item.record} />
                    ) : isFolder ? (
                      open ? <FolderOpen aria-hidden="true" className={`${iconClass} text-caramel`} style={{ color: tint ?? undefined }} /> : <Folder aria-hidden="true" className={`${iconClass} text-caramel`} style={{ color: tint ?? undefined }} />
                    ) : (
                      <FileText aria-hidden="true" className={`${iconClass} text-muted`} style={{ color: tint ?? undefined }} />
                    )}
                    <span className={`truncate ${active ? "font-medium text-foreground" : ""}`}>{item.title || t("Başlıksız belge")}</span>
                    {item.record && (
                      <span className="shrink-0 rounded-full bg-accent-soft/70 px-1.5 text-[10px] leading-4 text-muted group-focus-within/row:hidden group-hover/row:hidden [@media(hover:none)]:group-aria-selected/row:hidden">{recordInfo(item.record).label}</span>
                    )}
                  </button>
                )}
                {/* Shown on hover; on a touch screen only on the selected row, so a
                    phone's tree stays readable and no hidden button catches a tap. */}
                {canWrite && renaming !== item._id && (
                  <span className="absolute right-0.5 top-1/2 z-10 flex -translate-y-1/2 items-center rounded-lg bg-surface/95 pointer-events-none opacity-0 shadow-sm ring-1 ring-border transition-opacity group-hover/row:pointer-events-auto group-hover/row:opacity-100 group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100 [@media(hover:none)]:group-aria-selected/row:pointer-events-auto [@media(hover:none)]:group-aria-selected/row:opacity-100">
                    {isFolder && (
                      <>
                        <button type="button" title={t("Buraya belge ekle")} aria-label={t("Buraya belge ekle")} onClick={() => void add("doc", item._id)} className={small}>
                          <FilePlus2 aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                        <RecordMenu compact onPick={(record) => startNaming(record, item._id)} />
                        <button type="button" title={t("Buraya klasör ekle")} aria-label={t("Buraya klasör ekle")} onClick={() => void add("folder", item._id)} className={small}>
                          <FolderPlus aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                      </>
                    )}
                    <button type="button" title={t("Renk ve simge")} aria-label={t("Renk ve simge")} onClick={() => setStyling(item._id)} className={small}>
                      <Palette aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" title={t("Adını değiştir")} aria-label={t("Adını değiştir")} onClick={() => setRenaming(item._id)} className={small}>
                      <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      title={isFolder && !empty ? t("Klasörü ve içindekileri sil") : item.record ? t("Sil: kayıt da silinir") : t("Sil")}
                      aria-label={t("Sil")}
                      onClick={() => void confirmRemove(item)}
                      className={`${small} ${confirming === item._id ? "!bg-red-700 !text-white" : "hover:!text-red-700"}`}
                    >
                      {confirming === item._id ? <span className="px-1 text-[11px] font-medium">{t("Sil?")}</span> : <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />}
                    </button>
                  </span>
                )}
              </div>
              {open && empty && naming?.parentId !== item._id && (
                <p style={{ paddingLeft: `${1.75 + (depth + 1) * 0.9}rem` }} className="py-1 text-xs text-muted">
                  {t("Boş klasör")}
                </p>
              )}
              {naming?.parentId === item._id && nameForm(`${1.75 + (depth + 1) * 0.9}rem`)}
            </li>
          );
        })}
        {mark && "end" in mark && <li aria-hidden="true" className="mx-1 mt-1 h-0.5 rounded bg-caramel" />}
      </ul>
      {styling && byId.get(styling) && <StyleDialog item={byId.get(styling)!} onStyle={(patch) => void restyle(styling, patch)} onClose={() => setStyling(null)} />}
      {presetOpen && (
        <PresetDialog
          onClose={() => setPresetOpen(false)}
          onPick={(preset) => {
            setPresetOpen(false);
            void add("folder", homeFolder(), preset);
          }}
        />
      )}
    </div>
  );
}

// ---------- the workspace ----------

function Workspace({ book, canWrite }: { book: Doc<"books">; canWrite: boolean }) {
  const { t } = useI18n();
  const showToast = useToast();
  const tree = useQuery(api.projects.tree, { bookId: book._id });
  const create = useMutation(api.projects.create);
  const updateBook = useMutation(api.books.update);
  const router = useRouter();
  const pathname = usePathname();
  const items = useMemo<TreeItem[]>(() => tree ?? [], [tree]);
  // Link chips in the text show each document's current name (and that one is gone).
  useEffect(() => {
    if (tree === undefined || tree === null) return;
    setDocTitles(new Map(tree.map((item) => [item._id as string, item.title])));
    return () => setDocTitles(null);
  }, [tree]);
  const links = useQuery(api.projects.links, { bookId: book._id });
  const [panel, setPanel] = useTreePanel();
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  // The map made large is this panel made wider; the document stays beside it.
  const [sideView, setSideView] = useState<"tree" | "map">("tree");
  const [bigMap, setBigMap] = useState(false);
  const viewportWidth = useViewportWidth();
  const mapWide = bigMap && sideView === "map";
  const treeWidth = dragWidth ?? (mapWide ? Math.max(panel.width, Math.min(760, Math.round(viewportWidth * 0.45))) : panel.width);
  const treeCols = panel.open
    ? panel.side === "left" ? `${treeWidth}px minmax(0,1fr)` : `minmax(0,1fr) ${treeWidth}px`
    : panel.side === "left" ? "2.5rem minmax(0,1fr)" : "minmax(0,1fr) 2.5rem";
  const me = useQuery(api.users.me);
  const isOwner = me != null && book.ownerId === me._id;
  const [boardsHidden] = useBoardsHidden();
  const beside = viewportWidth >= BOARDS_FROM;
  const boards = me != null && beside && !boardsHidden;
  // The writer picks where the board stands (the look menu): out at the window's edge, with the page
  // taking all the room left of it, or close beside a page of at most 80rem, the two sitting in the
  // middle of the window together.
  const [look] = useWritingLook();
  const hugging = look.boards === "paper";
  const roomLeft = viewportWidth - BOARD_WIDTH - 32;
  const boxWidth = hugging ? Math.min(1280, roomLeft) : roomLeft;
  const boxLeft = hugging ? Math.max(0, (viewportWidth - boxWidth - 16 - BOARD_WIDTH) / 2) : 0;
  // The board stands at the window edge the folders are not at: the folders on the right send it left.
  const boardDock = panel.side === "right" ? "left" : "right";
  const boardsStyle = { maxWidth: boxWidth, marginLeft: boardDock === "left" ? boxLeft + BOARD_WIDTH + (hugging ? 16 : 32) : boxLeft, marginRight: 0 };
  const boardEdge = hugging ? boxLeft : 16;
  const [worldOpen, setWorldOpen] = useState(false);
  const [worldEntity, setWorldEntity] = useState<Id<"entities"> | null>(null);

  // The address names the open document, so a reload (or a copied address) comes back to it.
  const params = useSearchParams();
  const selected = params.get("doc");
  const open = useCallback(
    (id: string | null) => router.replace(id ? `${pathname}?doc=${encodeURIComponent(id)}` : pathname, { scroll: false }),
    [router, pathname],
  );
  // One that was deleted (here or elsewhere) simply isn't found any more.
  const current = selected ? items.find((item) => item._id === selected && item.type === "doc") : undefined;

  const wordCount = items.reduce((sum, item) => sum + item.words, 0);

  async function firstDoc() {
    try {
      open(await create({ bookId: book._id, type: "doc", title: t("Başlıksız belge") }));
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <main className={`${pageWide} pb-24 pt-5 sm:pt-6`} style={boards ? boardsStyle : undefined}>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em]">
            <Link href="/my-writing" className="link-draw inline-flex items-center gap-1 text-sm font-normal normal-case tracking-normal text-muted hover:text-foreground">
              <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /> {t("Yazılarım")}
            </Link>
            <span aria-hidden="true" className="text-muted/50">/</span>
            <span className="text-sapphire">{t("Proje")}</span>
          </p>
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
            className="mt-1 w-full min-w-0 bg-transparent font-display text-3xl leading-tight outline-none sm:text-4xl"
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-sm tabular-nums text-muted">
            {t("{n} belge", { n: items.filter((item) => item.type === "doc").length })} · {t("{n} kelime", { n: wordCount })}
          </p>
        </div>
      </div>

      <div
        style={{ "--tree-cols": treeCols } as CSSProperties}
        className={`mt-5 grid gap-6 md:[grid-template-columns:var(--tree-cols)] ${dragWidth === null ? "md:transition-[grid-template-columns] md:duration-200 motion-reduce:transition-none" : ""}`}
      >
        <ProjectFolderPanel
          open={panel.open}
          side={panel.side}
          width={treeWidth}
          min={TREE_MIN}
          max={Math.max(TREE_MAX, treeWidth)}
          onOpen={(next) => setPanel({ open: next })}
          onSide={(side) => setPanel({ side })}
          onResize={setDragWidth}
          onResizeEnd={(width) => {
            setPanel({ width });
            setDragWidth(null);
          }}
          view={sideView}
          onView={(next) => {
            setSideView(next);
            if (next === "tree") setBigMap(false);
          }}
          expanded={bigMap}
          onExpand={setBigMap}
        >
          {tree === undefined ? (
            <p className="text-sm text-muted">{t("Yükleniyor…")}</p>
          ) : tree === null ? (
            <p className="text-sm text-muted">{t("Bu proje bulunamadı.")}</p>
          ) : (
            sideView === "map" ? (
              <ProjectMap compact={!mapWide} items={items} edges={links ?? []} selected={current?._id ?? null} onOpen={open} />
            ) : (
              <>
                <div className="mb-3">
                  <BookTextSearch bookId={book._id} onOpen={(hit) => hit.kind === "doc" && open(hit.projectItemId)} />
                </div>
                <ProjectTree bookId={book._id} items={items} selected={selected} canWrite={canWrite} onSelect={open} />
              </>
            )
          )}
        </ProjectFolderPanel>
        <section className="min-w-0">
          {tree === undefined ? null : current?.record ? (
            <RecordPane
              key={current._id}
              itemId={current._id as Id<"projectItems">}
              bookId={book._id}
              items={items}
              onOpen={open}
              onOpenEntity={(id) => {
                setWorldEntity(id);
                setWorldOpen(true);
              }}
            />
          ) : current ? (
            <DocPane key={current._id} itemId={current._id as Id<"projectItems">} book={book} items={items} onOpen={open} />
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
            <EmptyState art="blank" compact title={t("Klasörlerden bir belge seç")}>
              {t("Ya da yeni bir belge ekle; sürükleyerek klasörlere taşıyabilirsin.")}
            </EmptyState>
          )}
        </section>
      </div>
      {me != null && (
        <div className={beside ? undefined : "mt-12 border-t border-border pt-6"}>
        <SideBoards
          bookId={book._id}
          contentWidth={0}
          viewportWidth={viewportWidth}
          sides={["right"]}
          dock={boardDock}
          reserved={BOARD_WIDTH}
          offset={boardEdge}
          inline={!beside}
          chapters={false}
          onOpenEntity={(id) => {
            // The universe opens in a drawer over the page, never on another page.
            if (!isOwner) return;
            setWorldEntity(id);
            setWorldOpen(true);
          }}
        />
        </div>
      )}
      {isOwner && <EntityDrawer bookId={book._id} open={worldOpen} onClose={() => setWorldOpen(false)} openId={worldEntity} onOpenId={setWorldEntity} />}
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
