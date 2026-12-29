"use client";

import ScrollRow from "@/components/ScrollRow";
import { writingLanguage } from "@/lib/locale";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, Link2, Sparkles, StickyNote, X } from "lucide-react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import type { EntityKind } from "@/convex/entityKinds";
import { ChapterEditor, ChapterReader, type ChapterEditorHandle, type PageView } from "@/components/Editor";
import EditorialSettings from "@/components/EditorialSettings";
import EntityDrawer from "@/components/entity/EntityDrawer";
import { WritingGoalBadge } from "@/components/Goals";
import PaperPicker from "@/components/PaperPicker";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { NotesDrawer } from "@/components/WritingChrome";
import WritingInsights from "@/components/WritingInsights";
import WritingLookMenu from "@/components/WritingLookMenu";
import WritingModeMenu from "@/components/WritingModeMenu";
import WritingNudge from "@/components/WritingNudge";
import { RoomHeartbeat } from "@/components/WritingRoom";
import WritingSprint from "@/components/WritingSprint";
import { useBookNames } from "@/lib/bookNames";
import type { DocRef } from "@/components/DocLinkMenu";
import { editorialFont, useEditorialSettings } from "@/lib/editorial";
import { hrefOfEntity, rememberOrigin, setChipInfo, targetOfEntity, targetOfLink, type ChipInfo, type LinkTarget } from "@/lib/docLink";
import { useI18n } from "@/lib/i18n";
import type { NoteEntry } from "@/lib/editorExtensions";
import { MM, usePaperChoice } from "@/lib/paper";
import ProjectIcon, { recordIcon } from "@/components/ProjectIcon";
import { pathOf, type TreeItem } from "@/lib/projectTree";
import { iconButton, inputBase } from "@/lib/ui";
import { isPlusSound, useWritingModes } from "@/lib/writingModes";
import { lookStyle, useWritingLook } from "@/lib/writingLook";

const SAVE_MS = 800;

// ---------- picking a document to link to ----------

export function LinkPicker({ items, currentId, onPick, onClose }: { items: TreeItem[]; currentId: string; onPick: (item: TreeItem) => void; onClose: () => void }) {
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
                  <ProjectIcon icon={item.icon} color={item.color} fallback={item.record ? recordIcon(item.record) : Link2} className="h-4 w-4 shrink-0 text-muted" />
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

// ---------- what a document links to, and what links to it ----------

const linkChip = "inline-flex max-w-full items-center gap-1.5 truncate rounded-lg border border-border bg-surface px-2.5 py-1 text-sm transition-colors hover:border-accent hover:text-accent";

export function DocLinks({ doc, onOpen }: { doc: { links: { _id: string; title: string }[]; backlinks: { _id: string; title: string }[] }; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  if (doc.links.length === 0 && doc.backlinks.length === 0) return null;
  return (
    <div className="mx-auto mt-10 grid max-w-[42rem] gap-6 border-t border-border px-6 pt-6 sm:grid-cols-2">
      <section>
        <h3 className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">{t("Bağlandığı belgeler")}</h3>
        <ul className="mt-2 flex flex-wrap gap-2">
          {doc.links.map((link) => (
            <li key={link._id} className="max-w-full">
              <button type="button" onClick={() => onOpen(link._id)} className={linkChip}>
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
              <button type="button" onClick={() => onOpen(link._id)} className={linkChip}>
                <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /> <span className="truncate">{link.title}</span>
              </button>
            </li>
          ))}
          {doc.backlinks.length === 0 && <li className="text-sm text-muted">—</li>}
        </ul>
      </section>
    </div>
  );
}

// ---------- one document ----------

// A project document with what the main writing screen has: the paper view,
// writing modes, look, goals and sprint, notes, and the book's names.
export default function DocPane({
  itemId,
  book,
  items,
  onOpen,
}: {
  itemId: Id<"projectItems">;
  book: Doc<"books">;
  items: TreeItem[];
  onOpen: (id: string) => void;
}) {
  const { t, locale, num } = useI18n();
  const showToast = useToast();
  const doc = useQuery(api.projects.get, { itemId });
  const me = useQuery(api.users.me);
  const names = useBookNames(book._id);
  const createEntity = useMutation(api.entities.create);
  const save = useMutation(api.projects.saveContent);
  const rename = useMutation(api.projects.rename);
  const editor = useRef<ChapterEditorHandle>(null);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [status, setStatus] = useState<"saved" | "saving" | "error">("saved");
  const [picking, setPicking] = useState(false);
  const [notes, setNotes] = useState<NoteEntry[]>([]);
  const [notesOpen, setNotesOpen] = useState(false);
  const [worldOpen, setWorldOpen] = useState(false);
  const [worldEntity, setWorldEntity] = useState<Id<"entities"> | null>(null);
  const [words, setWords] = useState(0);
  const [wordGain, setWordGain] = useState(0);
  const [combo, setCombo] = useState(0);
  const [arcadeScoreId, setArcadeScoreId] = useState(0);
  const [arcadePosition, setArcadePosition] = useState<{ left: number; top: number } | null>(null);

  const isOwner = me != null && book.ownerId === me._id;
  const [paper, choosePaper] = usePaperChoice();
  const [modes, changeModes] = useWritingModes();
  const isPlus = useQuery(api.plus.mine, {})?.isPlus === true;
  const playedModes = useMemo(() => (isPlusSound(modes.sound) && !isPlus ? { ...modes, sound: "none" as const } : modes), [modes, isPlus]);
  const [look, changeLook, resetLook] = useWritingLook();
  const [editorial] = useEditorialSettings();
  const lookApplies = !paper && !modes.editorial;

  // What a chip stands for (its kind's icon, an entity's current name).
  useEffect(() => {
    const info = new Map<string, ChipInfo>();
    for (const item of items) if (item.record) info.set(`#doc-${item._id}`, { kind: item.record });
    for (const name of names) if (name.id) info.set(`#entity-${name.id}`, { kind: name.kind, title: name.name });
    setChipInfo(info);
    return () => setChipInfo(null);
  }, [items, names]);

  // A highlighted name opens its entry: the project's document for it, or the world panel (the owner's).
  // While writing that takes Ctrl/⌘ + click, as a plain click puts the cursor.
  const canWrite = doc?.canWrite === true;
  const linkedNames = useMemo(
    () =>
      names.map((name) => {
        if (!name.id || !(isOwner || targetOfEntity(name.id, items).type === "item")) return name;
        const hint = canWrite ? t("Ctrl/⌘ + tık: aç") : t("Tıkla: aç");
        return { ...name, openable: true, detail: name.detail ? `${name.detail} · ${hint}` : hint };
      }),
    [names, items, isOwner, canWrite, t],
  );

  // The sheet is as wide as the room beside the folders allows.
  const paneRef = useRef<HTMLDivElement>(null);
  const [paneWidth, setPaneWidth] = useState(0);
  useEffect(() => {
    const pane = paneRef.current;
    if (!pane) return;
    const observer = new ResizeObserver(() => setPaneWidth(pane.clientWidth));
    observer.observe(pane);
    return () => observer.disconnect();
  }, []);
  const sheetRef = useRef<HTMLDivElement>(null);
  const pageContentRef = useRef<HTMLDivElement>(null);
  const [pageLayout, setPageLayout] = useState({ pages: 1, lastBlank: 0 });
  const [sheetHeight, setSheetHeight] = useState(0);
  const sheetWidth = paper ? paper.width * MM : 0;
  const scale = paper && paneWidth ? Math.min(1, paneWidth / sheetWidth) : 1;
  const pageView = useMemo<PageView | undefined>(
    () =>
      paper
        ? {
            paper,
            content: pageContentRef,
            scale,
            onLayout: (next) => setPageLayout((prev) => (prev.pages === next.pages && Math.abs(prev.lastBlank - next.lastBlank) < 0.5 ? prev : next)),
          }
        : undefined,
    [paper, scale],
  );
  useEffect(() => {
    const sheet = sheetRef.current;
    if (!paper || !sheet) return;
    const observer = new ResizeObserver(() => setSheetHeight(sheet.offsetHeight));
    observer.observe(sheet);
    return () => observer.disconnect();
  }, [paper, doc?._id]);

  const updateArcadePosition = useCallback(
    (position: { top: number; left: number }) => {
      const container = pageContentRef.current?.getBoundingClientRect();
      if (!container) {
        setArcadePosition(null);
        return;
      }
      setArcadePosition({ left: (position.left - container.left) / scale, top: (position.top - container.top) / scale - 30 });
    },
    [scale],
  );

  function handleWordCount(next: number) {
    const gained = next - words;
    setWords(next);
    if (!modes.arcade) {
      setCombo(0);
      return;
    }
    if (gained <= 0) {
      if (gained < 0) setCombo(0);
      return;
    }
    setCombo((value) => value + gained);
    setWordGain(gained);
    setArcadeScoreId((value) => value + 1);
    window.setTimeout(() => setWordGain(0), 700);
  }

  async function addName(name: string, nameKind: EntityKind, description?: string) {
    await createEntity({ kind: nameKind, name, summary: description, bookId: book._id });
  }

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
      timer.current = setTimeout(() => void flush(), SAVE_MS);
    },
    [flush],
  );

  // Whatever is still waiting goes out when you switch documents or leave, and Ctrl/⌘+S sends it now.
  useEffect(() => {
    const leave = () => void flush();
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        void flush();
      }
    };
    window.addEventListener("beforeunload", leave);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("beforeunload", leave);
      window.removeEventListener("keydown", onKey);
      void flush();
    };
  }, [flush]);

  if (doc === undefined) return <p className="py-10 text-sm text-muted">{t("Yükleniyor…")}</p>;
  if (doc === null) return <p className="py-10 text-sm text-muted">{t("Bu belge bulunamadı.")}</p>;

  const docRefs: DocRef[] = items
    .filter((item) => item.type === "doc" && item._id !== itemId)
    .map((item) => ({ id: item._id, title: item.title || t("Başlıksız belge"), path: pathOf(items, item._id) || undefined, kind: item.record ?? undefined }));
  const mentionRefs: DocRef[] = names.flatMap((name) =>
    name.id ? [{ id: name.id, title: name.name, path: name.detail, kind: name.kind, href: hrefOfEntity(name.id, items) }] : [],
  );

  // Goes to what a link or a name points at: the project's document for it, else the
  // world panel. The document it leaves is kept, so a record can offer the way back.
  function goTo(target: LinkTarget) {
    if (target.type === "item") {
      rememberOrigin({ from: itemId, title: doc?.title || t("Başlıksız belge"), to: target.id });
      onOpen(target.id);
    } else if (isOwner) {
      setWorldEntity(target.id as Id<"entities">);
      setWorldOpen(true);
    } else {
      showToast(t("Bu kayıt burada açılamıyor."));
    }
  }

  // A chip (or link) in the text opens its target; one whose document is gone says so.
  function openChip(chip: Element, anchor: boolean, event: React.SyntheticEvent) {
    event.preventDefault();
    event.stopPropagation();
    const target = targetOfLink(chip.getAttribute(anchor ? "href" : "data-doc-link") ?? "", items);
    if (target) goTo(target);
    else showToast(t("Bu bağlantının gittiği belge silinmiş."));
  }

  // The × on a chip takes the link out instead, and is the editor's to handle.
  function followLink(event: React.MouseEvent) {
    const target = event.target as HTMLElement;
    if (target.closest?.("[data-doc-link-x]")) return;
    const chip = target.closest?.("[data-doc-link]");
    if (chip) return openChip(chip, false, event);
    const anchor = target.closest?.("a[href^='#doc-']");
    if (anchor) return openChip(anchor, true, event);
    const name = target.closest<HTMLElement>("[data-entity-id][data-openable]");
    if (!name?.dataset.entityId || (canWrite && !(event.ctrlKey || event.metaKey))) return;
    event.preventDefault();
    event.stopPropagation();
    goTo(targetOfEntity(name.dataset.entityId, items));
  }

  // A chip you have tabbed to opens with Enter.
  function followKey(event: React.KeyboardEvent) {
    const chip = (event.target as HTMLElement).closest?.("[data-doc-link]");
    if (chip && event.key === "Enter") openChip(chip, false, event);
  }

  const where = pathOf(items, doc._id);
  const dot = status === "error" ? "bg-red-500" : status === "saving" ? "bg-sapphire animate-pulse" : "bg-[#4f9d69]";
  const drawerOpen = notesOpen || worldOpen;

  return (
    <div
      style={lookApplies ? lookStyle(look) : undefined}
      className={`${lookApplies ? "write-look" : ""} ${lookApplies && look.paragraph === "indent" ? "look-indent" : ""} ${modes.arcade ? "arcade-mode" : ""} ${modes.editorial ? "editorial-mode" : ""} ${modes.zen ? "zen-mode" : ""}`}
    >
      {/* The tools, kept in view while you scroll. */}
      <div className={`sticky top-0 z-30 -mx-1 mb-6 rounded-xl border border-border/70 bg-surface px-2 transition-opacity duration-500 ${modes.zen ? "opacity-30 hover:opacity-100 focus-within:opacity-100" : ""}`}>
        <div className="flex items-center gap-2 py-1">
          {doc.canWrite && (
            <span aria-live="polite" title={status === "error" ? t("Kaydedilemedi") : undefined} className="inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 text-xs text-muted">
              <span className={`h-1.5 w-1.5 rounded-full transition-colors ${dot}`} />
              <span className="sr-only sm:not-sr-only">{status === "saving" ? t("Kaydediliyor…") : status === "error" ? t("Kaydedilemedi") : t("Kaydedildi")}</span>
            </span>
          )}
          <RoomHeartbeat words={words} />
          <ScrollRow className="min-w-0 flex-1">
            <div className="flex w-max min-w-full items-center justify-end gap-1 py-0.5 [&>*]:shrink-0 [&>*]:whitespace-nowrap">
              <WritingGoalBadge />
              <WritingSprint words={words} />
              <PaperPicker paper={paper} pages={pageLayout.pages} onChoose={choosePaper} />
              <WritingLookMenu look={look} onChange={changeLook} onReset={resetLook} applies={lookApplies} />
              <WritingModeMenu modes={modes} onChange={changeModes} />
              {modes.editorial && <EditorialSettings />}
              <span className="hidden px-1 text-xs tabular-nums text-muted lg:inline">{t("{n} kelime", { n: num(words) })}</span>
              {doc.canWrite && (
                <button type="button" onClick={() => setPicking(true)} title={t("Belgeye bağla")} aria-label={t("Belgeye bağla")} className={iconButton}>
                  <Link2 aria-hidden="true" className="h-4 w-4" />
                </button>
              )}
              <button type="button" onClick={() => setNotesOpen(true)} title={t("Notların")} aria-label={t("Notların")} className={`${iconButton} relative`}>
                <StickyNote aria-hidden="true" className="h-4 w-4 text-caramel" />
                {notes.length > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-caramel-soft px-1.5 text-center text-[11px] font-semibold text-foreground">{notes.length}</span>
                )}
              </button>
              {isOwner && (
                <button type="button" onClick={() => setWorldOpen(true)} title={t("Bu yazının karakterleri, yerleri ve fazlası")} aria-label={t("Evren")} className={`${iconButton} relative`}>
                  <Sparkles aria-hidden="true" className="h-4 w-4 text-sapphire" />
                  {names.length > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-sapphire-soft px-1.5 text-center text-[11px] font-semibold text-foreground">{names.length}</span>
                  )}
                </button>
              )}
            </div>
          </ScrollRow>
        </div>
      </div>

      <div ref={paneRef} data-writing-canvas onClickCapture={followLink} onKeyDownCapture={followKey} className="overflow-x-clip [&_a[href^='#doc-']]:cursor-pointer [&_a[href^='#doc-']]:text-accent [&_a[href^='#doc-']]:underline [&_a[href^='#doc-']]:decoration-dotted [&_a[href^='#doc-']]:underline-offset-4">
        <div className={paper ? "mx-auto" : `mx-auto px-6 ${modes.zen ? "max-w-[36rem]" : lookApplies ? "max-w-[var(--look-width)]" : "max-w-[42rem]"}`} style={paper ? { width: sheetWidth * scale, height: sheetHeight ? sheetHeight * scale : undefined } : undefined}>
          <div
            ref={sheetRef}
            className={paper ? "paper-sheet" : undefined}
            style={
              paper
                ? {
                    width: sheetWidth,
                    padding: `${paper.marginTop * MM}px ${paper.marginX * MM}px 0`,
                    fontSize: modes.editorial ? `${editorial.fontSize}pt` : `${paper.fontPt}pt`,
                    transform: scale < 1 ? `scale(${scale})` : undefined,
                    transformOrigin: "top left",
                  }
                : undefined
            }
          >
            <div
              ref={pageContentRef}
              className="relative"
              style={
                modes.editorial
                  ? ({
                      "--editorial-body-font": editorialFont(editorial.bodyFont),
                      "--editorial-title-font": editorialFont(editorial.titleFont),
                      "--editorial-font-size": `${editorial.fontSize}pt`,
                      "--editorial-line-height": editorial.lineHeight,
                      "--editorial-title-size": `${editorial.titleSize}em`,
                    } as CSSProperties)
                  : undefined
              }
            >
              <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-sapphire">
                {doc.icon && <ProjectIcon icon={doc.icon} color={doc.color} fallback={Link2} className="h-3.5 w-3.5" />}
                <span className="truncate">{where || t("Belge")}</span>
              </p>
              <textarea
                key={doc._id + doc.title}
                defaultValue={doc.title}
                rows={1}
                readOnly={!doc.canWrite}
                maxLength={160}
                aria-label={t("Belgenin adı")}
                placeholder={t("Belgenin adı")}
                onChange={(event) => {
                  event.currentTarget.value = event.currentTarget.value.replace(/\n/gu, " ");
                }}
                onBlur={(event) => {
                  const next = event.currentTarget.value.trim();
                  if (doc.canWrite && next && next !== doc.title) rename({ itemId, title: next }).catch((err) => showToast(toastErrorMessage(err)));
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    editor.current?.focusStart();
                  }
                }}
                className={`mt-2 block w-full resize-none overflow-hidden border-none bg-transparent p-0 font-display font-medium leading-[1.12] text-foreground outline-none [field-sizing:content] placeholder:text-muted/45 ${paper ? "text-[2.1em]" : "text-[2.2rem] sm:text-[2.8rem]"}`}
              />
              <div aria-hidden="true" className={`flex items-center gap-3 text-caramel/80 ${paper ? "mb-[1.4em] mt-[0.9em]" : "mb-8 mt-6"}`}>
                <span className="h-px w-10 bg-caramel/60" />
                <span className="h-1.5 w-1.5 rotate-45 bg-caramel" />
              </div>
              {modes.arcade && wordGain > 0 && arcadePosition && (
                <span key={arcadeScoreId} aria-live="polite" className="pointer-events-none absolute z-20 arcade-score" style={{ left: arcadePosition.left, top: arcadePosition.top }}>
                  +{wordGain}
                </span>
              )}
              {modes.arcade && combo >= 3 && arcadePosition && (
                <span className="pointer-events-none absolute z-20 arcade-combo" style={{ left: arcadePosition.left, top: arcadePosition.top - 22 }}>
                  COMBO ×{combo}
                </span>
              )}
              {doc.canWrite ? (
                <ChapterEditor
                  ref={editor}
                  key={doc._id}
                  content={doc.content}
                  onChange={onChange}
                  onWordCount={handleWordCount}
                  onCursorRect={updateArcadePosition}
                  onNotesChange={setNotes}
                  names={linkedNames}
                  onAddName={isOwner ? addName : undefined}
                  placeholder={t("Yazmaya başla…")}
                  pageView={pageView}
                  modes={playedModes}
                  lang={book.language ?? writingLanguage(locale)}
                  docs={docRefs}
                  mentions={mentionRefs}
                />
              ) : (
                <ChapterReader content={doc.content} names={linkedNames} />
              )}
            </div>
            {paper && (
              <div className="relative" style={{ height: pageLayout.lastBlank + paper.marginBottom * MM }}>
                <span className="page-number">{pageLayout.pages}</span>
              </div>
            )}
          </div>
        </div>

        <div className={`mx-auto mt-10 max-w-[42rem] ${paper ? "" : "px-6"}`}>
          {doc.canWrite && doc.content.trim().length > 0 && <WritingInsights content={doc.content} />}
          {doc.canWrite && words > 0 && <WritingNudge words={words} />}
        </div>
      </div>

      <DocLinks doc={doc} onOpen={(id) => goTo({ type: "item", id })} />

      <NotesDrawer
        notes={notes}
        open={notesOpen}
        onClose={() => setNotesOpen(false)}
        onGo={(pos) => {
          setNotesOpen(false);
          editor.current?.goTo(pos);
        }}
      />
      {isOwner && <EntityDrawer bookId={book._id} open={worldOpen} onClose={() => setWorldOpen(false)} openId={worldEntity} onOpenId={setWorldEntity} />}
      {drawerOpen && (
        <button
          type="button"
          aria-label={t("Kapat")}
          onClick={() => {
            setNotesOpen(false);
            setWorldOpen(false);
          }}
          data-scroll-lock
          className="fixed inset-0 z-40 cursor-default bg-ink/10 backdrop-blur-[1px]"
        />
      )}

      {picking && (
        <LinkPicker
          items={items}
          currentId={itemId}
          onClose={() => setPicking(false)}
          onPick={(item) => {
            setPicking(false);
            editor.current?.insertDocLink(item._id, item.title);
          }}
        />
      )}
    </div>
  );
}
