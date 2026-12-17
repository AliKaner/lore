"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, Columns2, History as HistoryIcon, ListChecks, Rows2, Scissors, Sparkles, StickyNote } from "lucide-react";
import { buttonPrimary, buttonQuiet, buttonSecondary, buttonSmall, iconButton } from "@/lib/ui";
import WritingSprint from "@/components/WritingSprint";
import { RoomHeartbeat } from "@/components/WritingRoom";
import { errorText } from "@/components/entity/shared";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import type { WritingKind } from "@/convex/writingKinds";
import { ChapterEditor, type ChapterEditorHandle, type PageView } from "@/components/Editor";
import type { Editor } from "@tiptap/react";
import RhymeMenu from "@/components/RhymeMenu";
import PaperPicker from "@/components/PaperPicker";
import SideBoards, { useBoardsHidden } from "@/components/SideBoards";
import WritingModeMenu from "@/components/WritingModeMenu";
import TypewriterStage from "@/components/TypewriterStage";
import EditorialSettings from "@/components/EditorialSettings";
import { isPlusSound, useWritingModes } from "@/lib/writingModes";
import { useWritingLook, lookColumnWidth, lookStyle } from "@/lib/writingLook";
import WritingLookMenu from "@/components/WritingLookMenu";
import { MM, usePaperChoice } from "@/lib/paper";
import { editorialFont, useEditorialSettings } from "@/lib/editorial";
import {
  BookSettingsButton,
  HistoryDrawer,
  NotesDrawer,
  PublishPrivateDialog,
} from "@/components/WritingChrome";
import { useBookNames } from "@/lib/bookNames";
import type { NoteEntry } from "@/lib/editorExtensions";
import type { EntityKind } from "@/convex/entityKinds";
import EntityDrawer from "@/components/entity/EntityDrawer";
import WorkDiaryPanel from "@/components/WorkDiaryPanel";
import PoemFormMenu from "@/components/PoemFormMenu";
import { FREE_FORM, stanzaHtml, type PoemForm } from "@/lib/poemForms";
import SplitPane from "@/components/SplitPane";
import { readSplit, writeSplit, type SplitLayout } from "@/lib/splitView";
import { PetChip } from "@/components/Pet";
import { ThemeButton } from "@/components/ThemePicker";
import { WritingGoalBadge } from "@/components/Goals";
import WritingInsights from "@/components/WritingInsights";
import WritingNudge from "@/components/WritingNudge";
import StoryOverview from "@/components/StoryOverview";
import { todayTitle } from "@/lib/localized";
import { intlLocale, useI18n, type Locale } from "@/lib/i18n";
import { useOnline } from "@/lib/useOnline";
import { classifySaveError, retries, retryDelay, serverMessage, type SaveFailure } from "@/lib/autosaveRetry";
import { useWritingKinds } from "@/lib/localized";

const AUTOSAVE_MS = 1500;

function subscribeResize(onChange: () => void) {
  window.addEventListener("resize", onChange);
  return () => window.removeEventListener("resize", onChange);
}
function useViewportWidth() {
  return useSyncExternalStore(subscribeResize, () => window.innerWidth, () => 1280);
}

type Status = "draft" | "published";
type Snapshot = { title: string; content: string };
type Backup = Snapshot & { at: number };
type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; at: number }
  // `failures` in a row, for the backoff; `message` is the server's own words.
  | { kind: "error"; failure: SaveFailure; message: string | null; failures: number; text: Snapshot };

// Unsaved text is mirrored to this device so a closed tab, a crash or a lost
// connection never costs the writer their words.
function backupKey(bookId: string, chapterId: string | undefined, parentId: string | undefined) {
  return chapterId
    ? `booktion:yazi:${chapterId}`
    : `booktion:yazi:yeni:${bookId}:${parentId ?? "kok"}`;
}

function readBackup(key: string): Backup | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as Backup) : null;
  } catch {
    return null;
  }
}

function writeBackup(key: string, snapshot: Snapshot) {
  try {
    window.localStorage.setItem(key, JSON.stringify({ ...snapshot, at: Date.now() }));
  } catch {
    // Storage full or blocked: the server autosave still runs.
  }
}

function clearBackup(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Nothing to clear.
  }
}

function clock(at: number, locale: Locale) {
  return new Date(at).toLocaleTimeString(intlLocale(locale), { hour: "2-digit", minute: "2-digit" });
}

// The writing screen. Like Medium or a Pages document: a calm sheet, a large
// title, the text in a wide column, and a slim bar on top that steps back
// while you type.
export default function ChapterForm({
  bookId,
  parentChapterId,
  existingChapter,
  kind = "book",
  backHref,
  backLabel,
  eyebrow,
  intro,
  footer,
}: {
  bookId: Id<"books">;
  parentChapterId?: Id<"chapters">;
  existingChapter?: Doc<"chapters">;
  kind?: WritingKind;
  backHref: string;
  backLabel?: string;
  eyebrow?: string;
  intro?: string;
  footer?: ReactNode;
}) {
  const cfg = useWritingKinds()[kind];
  const { t, locale, num } = useI18n();
  backLabel ??= t("Geri dön");
  const createChapter = useMutation(api.chapters.create);
  const updateChapter = useMutation(api.chapters.update);
  const updateBook = useMutation(api.books.update);
  const [askPublish, setAskPublish] = useState(false);
  const createEntity = useMutation(api.entities.create);
  const book = useQuery(api.books.get, { bookId });
  const me = useQuery(api.users.me);
  const names = useBookNames(bookId);
  const router = useRouter();
  const isOwner = book != null && me != null && book.ownerId === me._id;

  // Errors surface inside the floating toolbar that asked for this.
  async function addName(name: string, nameKind: EntityKind, description?: string) {
    await createEntity({ kind: nameKind, name, summary: description, bookId });
  }

  // A published text is never changed behind the reader's back: edits to it
  // are kept on this device until the writer chooses to update it.
  const liveEdit = existingChapter?.status === "published";
  const fallbackTitle = t("Başlıksız {unit}", { unit: cfg.unit.toLocaleLowerCase(intlLocale(locale)) });

  const [initial] = useState<Snapshot>(() => ({
    title: existingChapter?.title ?? (cfg.datedTitle ? todayTitle(locale) : ""),
    content: existingChapter?.content ?? cfg.template ?? "",
  }));
  const [title, setTitle] = useState(initial.title);
  const [content, setContent] = useState(initial.content);
  const [saved, setSaved] = useState<Snapshot>(initial);
  const [words, setWords] = useState(0);
  const [wordGain, setWordGain] = useState(0);
  const [combo, setCombo] = useState(0);
  const [arcadeScoreId, setArcadeScoreId] = useState(0);
  const [arcadePosition, setArcadePosition] = useState<{ left: number; top: number } | null>(null);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  // Without a connection the text waits on this device; saving resumes when
  // the connection is back.
  const online = useOnline();
  const [submitting, setSubmitting] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editorKey, setEditorKey] = useState(0);
  const [notes, setNotes] = useState<NoteEntry[]>([]);
  const [notesOpen, setNotesOpen] = useState(false);
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [workDiaryOpen, setWorkDiaryOpen] = useState(false);
  const [draftChapterSummary, setDraftChapterSummary] = useState("");
  // Page view: the text on sheets of a real paper size.
  const [paper, choosePaper] = usePaperChoice();
  const [modes, changeModes] = useWritingModes();
  // A Plus sound only plays for a member; without Plus the page stays quiet
  // (the menu keeps the writer's choice for when they have it).
  const isPlus = useQuery(api.plus.mine, {})?.isPlus === true;
  const playedModes = useMemo(() => (isPlusSound(modes.sound) && !isPlus ? { ...modes, sound: "none" as const } : modes), [modes, isPlus]);
  const [look, changeLook, resetLook] = useWritingLook();
  const [editorial] = useEditorialSettings();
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
  const viewportWidth = useViewportWidth();
  const sheetRef = useRef<HTMLDivElement>(null);
  const pageContentRef = useRef<HTMLDivElement>(null);
  const [pageLayout, setPageLayout] = useState({ pages: 1, lastBlank: 0 });
  const [sheetHeight, setSheetHeight] = useState(0);
  const sheetWidth = paper ? paper.width * MM : 0;
  const scale = paper ? Math.min(1, (viewportWidth - 32) / sheetWidth) : 1;
  const updateArcadePosition = useCallback(
    (position: { top: number; left: number }) => {
      const container = pageContentRef.current?.getBoundingClientRect();
      if (!container) {
        setArcadePosition(null);
        return;
      }
      setArcadePosition({
        left: (position.left - container.left) / scale,
        top: (position.top - container.top) / scale - 30,
      });
    },
    [scale],
  );
  const pageView = useMemo<PageView | undefined>(
    () =>
      paper
        ? {
            paper,
            content: pageContentRef,
            scale,
            onLayout: (next) =>
              setPageLayout((prev) =>
                prev.pages === next.pages && Math.abs(prev.lastBlank - next.lastBlank) < 0.5 ? prev : next,
              ),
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
  }, [paper]);
  const [worldOpen, setWorldOpen] = useState(false);
  const [worldEntity, setWorldEntity] = useState<Id<"entities"> | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [savedChapterId, setSavedChapterId] = useState<Id<"chapters"> | undefined>(
    existingChapter?._id,
  );
  const [calm, setCalm] = useState(false);
  const [splitting, setSplitting] = useState(false);
  const splitChapter = useMutation(api.chapters.splitAt);
  const editorRef = useRef<ChapterEditorHandle>(null);
  const [poemForm, setPoemForm] = useState<PoemForm>(FREE_FORM);
  const [poemScheme, setPoemScheme] = useState<string | null>(null);
  const [poemEditor, setPoemEditor] = useState<Editor | null>(null);
  const [split, setSplit] = useState<SplitLayout>(readSplit);
  function chooseSplit(next: SplitLayout) {
    setSplit(next);
    writeSplit(next);
  }
  // The Daktilo mode is a scene of its own: the plain sheet in the typewriter's
  // face, with the backdrop, rail and dock. The page view and a second page
  // have their own layouts, so it stands aside for them.
  const stage = modes.typewriter && !paper && split === "off";
  const [caret, setCaret] = useState<{ left: number; top: number } | null>(null);
  const [openedAt] = useState(() => Date.now());
  const handleCursorRect = useCallback(
    (position: { top: number; left: number }) => {
      updateArcadePosition(position);
      setCaret(position);
    },
    [updateArcadePosition],
  );
  const poemLang = (book?.language ?? locale) === "en" ? "en" : "tr";
  const verse = kind === "poetry" || kind === "lyrics";

  // While the writer types, the top bar steps back; moving the mouse brings
  // it back.
  useEffect(() => {
    let lastX = -1;
    let lastY = -1;
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey || event.key.length > 1) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("[data-writing-canvas]")) setCalm(true);
    }
    function onMove(event: MouseEvent) {
      if (lastX >= 0 && Math.abs(event.clientX - lastX) + Math.abs(event.clientY - lastY) > 6) {
        setCalm(false);
      }
      lastX = event.clientX;
      lastY = event.clientY;
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousemove", onMove);
    };
  }, []);

  const newKey = backupKey(bookId, undefined, parentChapterId);
  const chapterIdRef = useRef<Id<"chapters"> | undefined>(existingChapter?._id);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const failureStreak = useRef(0);

  const [restorable, setRestorable] = useState<Backup | null>(() => {
    const backup = readBackup(backupKey(bookId, existingChapter?._id, parentChapterId));
    if (!backup) return null;
    const differs = backup.title !== initial.title || backup.content !== initial.content;
    return differs ? backup : null;
  });

  const dirty = title !== saved.title || content !== saved.content;

  function persist(status: Status): Promise<Id<"chapters">> {
    const snapshot: Snapshot = { title, content };
    const run = async () => {
      setSaveState({ kind: "saving" });
      const payload = {
        title: snapshot.title.trim() || fallbackTitle,
        content: snapshot.content,
        status,
      };
      if (chapterIdRef.current) {
        await updateChapter({ chapterId: chapterIdRef.current, ...payload });
      } else {
        const id = await createChapter({ bookId, parentChapterId, ...payload });
        chapterIdRef.current = id;
        setSavedChapterId(id);
        clearBackup(newKey);
        // Reloading now reopens this draft instead of starting a new one.
        window.history.replaceState(null, "", `/book/${bookId}/chapter/${id}/edit`);
      }
      setSaved(snapshot);
      failureStreak.current = 0;
      setSaveState({ kind: "saved", at: Date.now() });
      return chapterIdRef.current;
    };
    const result = queue.current.then(run);
    queue.current = result.catch(() => undefined);
    return result.catch((err: unknown) => {
      failureStreak.current += 1;
      setSaveState({
        kind: "error",
        failure: classifySaveError(err),
        message: serverMessage(err),
        failures: failureStreak.current,
        text: snapshot,
      });
      throw err;
    });
  }

  // Mirror unsaved text to this device; drop the copy once the server has it.
  // Left alone while an older copy is waiting for the writer's decision.
  useEffect(() => {
    if (restorable) return;
    const key = backupKey(bookId, chapterIdRef.current, parentChapterId);
    if (dirty) writeBackup(key, { title, content });
    else clearBackup(key);
  }, [bookId, parentChapterId, title, content, dirty, restorable]);

  const autosave = useEffectEvent(() => {
    void persist("draft").catch(() => undefined);
  });

  // Back online with words waiting: no reason to keep them waiting longer.
  const wasOnline = useRef(online);
  const justOnline = useRef(false);
  useEffect(() => {
    if (online && !wasOnline.current) justOnline.current = true;
    wasOnline.current = online;
  }, [online]);

  useEffect(() => {
    if (!online || liveEdit || !dirty || submitting || restorable) return;
    // A save the server refused will be refused again: stop, the bar says why.
    if (saveState.kind === "error" && !retries(saveState.failure)) {
      // Unless the writer has since changed what the server turned down
      // (shortened a text that was too long, say).
      const edited = saveState.text.title !== title || saveState.text.content !== content;
      if (saveState.failure !== "rejected" || !edited) return;
    }
    const delay = justOnline.current
      ? 0
      : saveState.kind === "error" && retries(saveState.failure)
        ? retryDelay(saveState.failures)
        : AUTOSAVE_MS;
    justOnline.current = false;
    const timer = window.setTimeout(autosave, delay);
    return () => window.clearTimeout(timer);
  }, [title, content, dirty, liveEdit, submitting, restorable, online, saveState]);

  // Closing the tab with unsaved words asks first.
  useEffect(() => {
    if (!dirty && saveState.kind !== "saving") return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saveState.kind]);

  // Ctrl/Cmd+S saves where it would anyway: a draft stays a draft, a
  // published text is updated.
  const saveShortcut = useEffectEvent((event: KeyboardEvent) => {
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "s") return;
    event.preventDefault();
    if (dirty && !submitting) void persist(liveEdit ? "published" : "draft").catch(() => undefined);
  });
  useEffect(() => {
    window.addEventListener("keydown", saveShortcut);
    return () => window.removeEventListener("keydown", saveShortcut);
  }, []);

  // A private writing's published chapter is still seen by no one. Say so
  // before publishing, unless the writer asked not to be asked for this one.
  const quietKey = `booktion:yayin-sorma:${bookId}`;
  function requestPublish() {
    let quiet = false;
    try {
      quiet = window.localStorage.getItem(quietKey) === "1";
    } catch {
      // Ask anyway.
    }
    if (!liveEdit && isOwner && book?.visibility === "private" && !quiet) {
      setAskPublish(true);
      return;
    }
    void handleSubmit("published");
  }

  async function publishWith(open: boolean, dontAskAgain: boolean) {
    setAskPublish(false);
    if (dontAskAgain && !open) {
      try {
        window.localStorage.setItem(quietKey, "1");
      } catch {
        // Not remembered.
      }
    }
    if (open) {
      try {
        await updateBook({ bookId, visibility: "public" });
      } catch (err) {
        setError(t(err instanceof Error ? err.message : "Yazı herkese açılamadı."));
        return;
      }
    }
    await handleSubmit("published");
  }

  async function handleSubmit(status: Status) {
    setError(null);
    setSubmitting(status);
    try {
      const chapterId = await persist(status);
      clearBackup(backupKey(bookId, chapterId, parentChapterId));
      clearBackup(newKey);
      router.push(`/book/${bookId}/chapter/${chapterId}`);
    } catch (err) {
      setError(t(err instanceof Error ? err.message : "Bir şeyler ters gitti."));
      setSubmitting(null);
    }
  }

  // Opens the reading page of this chapter. A draft is saved first so the
  // page shows the latest words; a published text's unpublished edits wait
  // on this device, as they would anyway.
  async function openReading() {
    let chapterId = chapterIdRef.current;
    if (!chapterId) return;
    if (dirty && !liveEdit) {
      try {
        chapterId = await persist("draft");
      } catch {
        return;
      }
    }
    router.push(`/book/${bookId}/chapter/${chapterId}`);
  }

  // Everything after the cursor becomes the next chapter.
  async function splitHere() {
    const chapterId = chapterIdRef.current;
    const parts = editorRef.current?.splitAtCursor();
    if (!chapterId || !parts) return;
    setSplitting(true);
    setError(null);
    try {
      const tailId = await splitChapter({ chapterId, head: parts.head, tail: parts.tail, tailTitle: `${title.trim() || fallbackTitle} (2)` });
      clearBackup(backupKey(bookId, chapterId, parentChapterId));
      router.push(`/book/${bookId}/chapter/${tailId}/edit`);
    } catch (err) {
      setError(t(errorText(err)));
      setSplitting(false);
    }
  }

  function restore() {
    if (!restorable) return;
    setTitle(restorable.title);
    setContent(restorable.content);
    setEditorKey((key) => key + 1);
    setRestorable(null);
  }

  function discardBackup() {
    clearBackup(backupKey(bookId, existingChapter?._id, parentChapterId));
    setRestorable(null);
  }

  // One short word or two for the top bar; the long version is the tooltip.
  const status: { tone: "ok" | "busy" | "pending" | "error" | "quiet"; label: string; hint: string } =
    (() => {
      if (!online) {
        return {
          tone: "pending",
          label: t("Çevrimdışı"),
          hint: t("Yazdıkların bu cihazda saklanıyor; bağlantı gelince kendiliğinden kaydedilecek."),
        };
      }
      if (saveState.kind === "saving") {
        return { tone: "busy", label: t("Kaydediliyor…"), hint: t("Taslağın sunucuya kaydediliyor.") };
      }
      if (saveState.kind === "error") {
        const kept = t("Metnin bu cihazda saklanıyor.");
        const hint = {
          network: t("Bağlantını kontrol et. Metnin bu cihazda saklanıyor."),
          permission: `${t("Bu bölümü artık kaydedemezsin.")} ${kept}`,
          notFound: `${t("Bu bölüm artık yok.")} ${kept}`,
          rateLimit: `${t("Çok hızlı kaydediyorsun; biraz bekleyip Ctrl+S ile kaydet.")} ${kept}`,
          rejected: `${saveState.message ? t(saveState.message) : t("Kaydedilemedi")} ${kept}`,
        }[saveState.failure];
        return { tone: "error", label: t("Kaydedilemedi"), hint };
      }
      if (liveEdit && dirty) {
        return {
          tone: "pending",
          label: t("Yayına alınmadı"),
          hint: t("Okurlar hâlâ eski metni görüyor; değişiklikler “Güncelle”ye basınca yayına girer."),
        };
      }
      if (dirty) return { tone: "pending", label: t("Düzenleniyor"), hint: t("Birazdan kendiliğinden kaydedilecek.") };
      if (saveState.kind === "saved") {
        return {
          tone: "ok",
          label: `${t("Kaydedildi")} · ${clock(saveState.at, locale)}`,
          hint: liveEdit ? t("Yayındaki metin güncellendi.") : t("Taslak sunucuda ve bu cihazda."),
        };
      }
      return existingChapter
        ? { tone: "ok", label: t("Kaydedildi"), hint: t("Son hâli sunucuda.") }
        : { tone: "quiet", label: t("Taslak"), hint: t("Yazmaya başladığında kendiliğinden kaydedilir.") };
    })();

  const dot = {
    ok: "bg-[#4f9d69]",
    busy: "bg-sapphire animate-pulse",
    pending: "bg-caramel",
    error: "bg-red-500",
    quiet: "bg-border-hover",
  }[status.tone];

  // The writer's own type applies to the plain sheet only (the typewriter's stage sets its own).
  const lookApplies = !paper && !modes.editorial && !stage;
  const stageDate = new Date(existingChapter?._creationTime ?? openedAt).toLocaleDateString(intlLocale(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  // With no width limit the text runs from board to board, so it is told how much room that is.
  const [boardsHidden] = useBoardsHidden();
  const boardsOn = !!me && split !== "side" && !boardsHidden && viewportWidth >= 1120;
  const columnPx = lookColumnWidth(look, viewportWidth, boardsOn);

  const disabled = submitting !== null || (title.trim().length === 0 && words === 0);

  return (
    <div
      style={lookApplies ? lookStyle(look, columnPx) : undefined}
      data-stage={stage ? modes.stage : undefined}
      className={`min-h-screen ${stage ? "typewriter-stage" : paper ? "bg-background" : "bg-surface"} ${lookApplies ? "write-look" : ""} ${lookApplies && look.paragraph === "indent" ? "look-indent" : ""} ${modes.arcade ? "arcade-mode" : ""} ${modes.editorial ? "editorial-mode" : ""} ${modes.zen ? "zen-mode" : ""}`}>
      {stage && (
        <TypewriterStage
          modes={modes}
          onChange={changeModes}
          words={words}
          caret={caret}
          columnRef={pageContentRef}
          onExit={() => changeModes({ typewriter: false })}
        />
      )}
      {/* Top bar */}
      <header
        className={`sticky top-0 z-40 border-b bg-surface/85 backdrop-blur-md transition-[opacity,border-color] duration-500 ${
          modes.zen || stage || calm ? "border-transparent opacity-[0.18] hover:opacity-100 focus-within:opacity-100" : "border-border/70 opacity-100"
        }`}
      >
        <div className="relative mx-auto flex h-14 max-w-6xl items-center gap-2 px-3 sm:gap-3 sm:px-6">
          <Link
            href={backHref}
            aria-label={backLabel}
            title={backLabel}
            className={iconButton}
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          </Link>
          <div className="flex min-w-0 shrink items-center gap-3 overflow-hidden">
            <p className="hidden min-w-0 max-w-[18rem] truncate text-sm xl:block">
              <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sapphire">
                {cfg.label}
              </span>
              {book && <span className="text-muted"> · {book.title}</span>}
            </p>
            <span
              aria-live="polite"
              title={status.hint}
              className={`inline-flex h-7 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs transition-colors ${
                status.tone === "error" ? "bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300" : "text-muted"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full transition-colors ${dot}`} />
              <span className="sr-only sm:not-sr-only">{status.label}</span>
            </span>
          </div>
          <RoomHeartbeat words={words} />
          {/* Tools scroll sideways when there are more than fit; the publish
              actions beside them never leave the line. */}
          <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none]">
          <div className="flex w-max min-w-full items-center justify-end gap-1 py-1 [&>*]:shrink-0 [&>*]:whitespace-nowrap">
          <PetChip />
          <WritingGoalBadge />
          <WritingSprint words={words} />
          <PaperPicker paper={paper} pages={pageLayout.pages} onChoose={choosePaper} />
          <WritingLookMenu look={look} onChange={changeLook} onReset={resetLook} applies={lookApplies} />
          <WritingModeMenu modes={modes} onChange={changeModes} />
          <button
            type="button"
            onClick={() => chooseSplit(split === "off" ? "side" : split === "side" ? "stack" : "off")}
            title={split === "off" ? t("İkinci sayfa aç (yan yana)") : split === "side" ? t("Alt alta yap") : t("İkinci sayfayı kapat")}
            aria-label={t("İkinci sayfa")}
            aria-pressed={split !== "off"}
            className={`${iconButton} ${split !== "off" ? "!bg-accent-soft/70 !text-foreground" : ""}`}
          >
            {split === "stack" ? <Rows2 aria-hidden="true" className="h-4 w-4" /> : <Columns2 aria-hidden="true" className="h-4 w-4" />}
          </button>
          {kind === "poetry" && (
            <PoemFormMenu
              form={poemForm}
              scheme={poemScheme}
              lang={poemLang}
              title={t("Şiir biçimi")}
              hint={t("Biçim seçince her dizenin hece hedefi izlenir; tutmayan dizeler “7/8” gibi gösterilir.")}
              onForm={setPoemForm}
              onScheme={setPoemScheme}
              actions={
                poemForm.id === "free"
                  ? []
                  : [{ label: t("+ Bir {n} dizelik kıta ekle", { n: poemForm.lines }), run: () => editorRef.current?.insertHtml(stanzaHtml(poemForm)) }]
              }
            />
          )}
          {!verse && (
            <PoemFormMenu
              form={null}
              lang={poemLang}
              title={t("Şiir ekle")}
              hint={t("Bir biçim seç; imlecin altına bir şiir bloğu açılır. Blokta her satır bir dize, boş satır kıta ayırır; düzyazıya dönmek için art arda üç Enter bas.")}
              onForm={(form) => editorRef.current?.insertPoem(form.id === "free" ? null : form.id)}
              actions={[{ label: t("Seçili paragrafları şiir bloğu yap"), run: () => editorRef.current?.togglePoem() }]}
            />
          )}
          {verse && poemEditor && <RhymeMenu editor={poemEditor} lang={poemLang} />}
          {isOwner && book && (
            <button
              type="button"
              onClick={() => setOverviewOpen(true)}
              title={t("Hikâye özeti ve adımları")}
              aria-label={t("Hikâye özeti ve adımları")}
              className={iconButton}
            >
              <ListChecks aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
          {modes.editorial && <EditorialSettings />}
          {isOwner && (book?.kind === "diary" || book?.kind === "journal") && (
            <button
              type="button"
              onClick={() => setWorkDiaryOpen(true)}
              title={t("İş günlüğü")}
              aria-label={t("İş günlüğü")}
              className={iconButton}
            >
              <BookOpen aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
          <span className="hidden px-1 text-xs tabular-nums text-muted xl:inline">
            {t("{n} kelime", { n: num(words) })}
          </span>
          <button
            type="button"
            onClick={() => setNotesOpen(true)}
            title={t("Notların")}
            aria-label={t("Notların")}
            className={`${iconButton} relative`}
          >
            <StickyNote aria-hidden="true" className="h-4 w-4 text-caramel" />
            {notes.length > 0 && (
              <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-caramel-soft px-1.5 text-center text-[11px] font-semibold text-foreground">
                {notes.length}
              </span>
            )}
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setWorldOpen(true)}
              title={t("Bu yazının karakterleri, yerleri ve fazlası")}
              aria-label={t("Evren")}
              className={`${iconButton} relative`}
            >
              <Sparkles aria-hidden="true" className="h-4 w-4 text-sapphire" />
              {names.length > 0 && (
                <span className="absolute -right-0.5 -top-0.5 min-w-5 rounded-full bg-sapphire-soft px-1.5 text-center text-[11px] font-semibold text-foreground">
                  {names.length}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            title={t("Sürüm geçmişi")}
            aria-label={t("Sürüm geçmişi")}
            className={iconButton}
          >
            <HistoryIcon aria-hidden="true" className="h-4 w-4" />
          </button>
          {savedChapterId && (
            <button
              type="button"
              onClick={() => void openReading()}
              disabled={submitting !== null}
              title={
                liveEdit && dirty
                  ? t("Okurların gördüğü yayındaki metni aç. Değişikliklerin bu cihazda bekler.")
                  : t("Bu bölümü okurların gördüğü gibi aç")
              }
              aria-label={t("Oku")}
              className={`${iconButton} disabled:opacity-50`}
            >
              <BookOpen aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
          {savedChapterId && (
            <button
              type="button"
              onClick={() => void splitHere()}
              disabled={splitting || submitting !== null}
              title={t("Bölümü buradan böl")}
              aria-label={t("Bölümü buradan böl")}
              className={`${iconButton} disabled:opacity-50`}
            >
              <Scissors aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
          <ThemeButton />
          {isOwner && book && <BookSettingsButton book={book} />}
          </div>
          </div>
          {/* Publish actions: always on the line, always last. */}
          <div className="flex shrink-0 items-center gap-2">
            {liveEdit && (
              <button
                type="button"
                onClick={() => void handleSubmit("draft")}
                disabled={submitting !== null}
                title={t("Okurlardan gizle, taslağa çevir")}
                className={`${buttonQuiet} ${buttonSmall} max-sm:hidden`}
              >
                {submitting === "draft" ? t("Çevriliyor…") : t("Taslağa çevir")}
              </button>
            )}
            <button
              type="button"
              onClick={requestPublish}
              disabled={disabled}
              className={`${buttonPrimary} ${buttonSmall}`}
            >
              {submitting === "published" ? t("Yayınlanıyor…") : liveEdit ? t("Güncelle") : t("Yayınla")}
            </button>
          </div>
        </div>
      </header>

      {(restorable || error) && (
        <div className="mx-auto mt-4 max-w-[42rem] px-6">
          {restorable && (
            <div
              role="status"
              className="menu-pop flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-caramel/70 bg-caramel-soft px-4 py-3 text-sm text-foreground"
            >
              <span className="min-w-[12rem] flex-1">
                {t("Bu cihazda {time} saatinden kalma, kaydedilmemiş bir sürüm var.", { time: clock(restorable.at, locale) })}
              </span>
              <div className="flex items-center gap-2">
                <button onClick={restore} className={`${buttonPrimary} ${buttonSmall}`}>
                  {t("Geri yükle")}
                </button>
                <button onClick={discardBackup} className={`${buttonQuiet} ${buttonSmall}`}>
                  {t("Yok say")}
                </button>
              </div>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}
        </div>
      )}

      {/* The sheet */}
      <div className={split === "side" ? "flex items-start" : undefined}>
      <main
        data-writing-canvas
        className={`${split === "side" ? "min-w-0 flex-1 " : ""}${stage ? "stage-sheet " : ""}${paper ? "overflow-x-clip px-4 pt-8 sm:pt-12" : `mx-auto ${modes.zen ? "max-w-[36rem]" : lookApplies ? "max-w-[var(--look-width)]" : "max-w-[42rem]"} px-6 pt-12 sm:pt-20`} ${
          // Room below the last line, so the typewriter can keep it mid-screen.
          split === "stack" ? "pb-12" : modes.typewriter ? "pb-[62vh]" : "pb-40"
        }`}
      >
        {/* The same tree in both views, so switching keeps the editor (and its
            undo history) alive. */}
        <div
          className={paper ? "mx-auto" : undefined}
          style={paper ? { width: sheetWidth * scale, height: sheetHeight ? sheetHeight * scale : undefined } : undefined}
        >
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
              {stage && !cfg.datedTitle && <p className="stage-date">{stageDate}</p>}
              {eyebrow && !paper && !stage && (
                <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-sapphire">{eyebrow}</p>
              )}
              <textarea
                value={title}
                rows={1}
                onChange={(event) => setTitle(event.target.value.replace(/\n/gu, " "))}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    editorRef.current?.focusStart();
                  }
                }}
                placeholder={cfg.unitTitlePlaceholder}
                aria-label={t("Başlık")}
                className={`chapter-title block w-full resize-none overflow-hidden border-none bg-transparent p-0 font-display font-medium leading-[1.12] text-foreground outline-none [field-sizing:content] placeholder:text-muted/45 ${
                  paper ? "text-[2.1em]" : "mt-3 text-[2.4rem] sm:text-[3.1rem]"
                }`}
              />
              {intro && !paper && !stage && <p className="mt-4 text-[15px] leading-relaxed text-muted">{intro}</p>}
              {stage ? (
                <div aria-hidden="true" className="stage-rule" />
              ) : (
                <div
                  aria-hidden="true"
                  className={`flex items-center gap-3 text-caramel/80 ${paper ? "mb-[1.4em] mt-[0.9em]" : "mb-9 mt-7"}`}
                >
                  <span className="h-px w-10 bg-caramel/60" />
                  <span className="h-1.5 w-1.5 rotate-45 bg-caramel" />
                </div>
              )}
                {modes.arcade && wordGain > 0 && arcadePosition && (
                  <span
                    key={arcadeScoreId}
                    aria-live="polite"
                    className="pointer-events-none absolute z-20 arcade-score"
                    style={{ left: arcadePosition.left, top: arcadePosition.top }}
                  >
                    +{wordGain}
                  </span>
                )}
                {modes.arcade && combo >= 3 && arcadePosition && (
                  <span className="pointer-events-none absolute z-20 arcade-combo" style={{ left: arcadePosition.left, top: arcadePosition.top - 22 }}>
                    COMBO ×{combo}
                  </span>
                )}
              <ChapterEditor
                ref={editorRef}
                key={editorKey}
                content={content}
                onChange={setContent}
                onWordCount={handleWordCount}
                onCursorRect={handleCursorRect}
                onNotesChange={setNotes}
                names={names}
                onAddName={isOwner ? addName : undefined}
                placeholder={t("Yazmaya başla…")}
                pageView={pageView}
                modes={playedModes}
                lang={book?.language ?? locale}
                poetry={verse}
                form={kind === "poetry" ? poemForm.id : null}
                scheme={kind === "poetry" ? poemScheme : null}
                onReady={setPoemEditor}
                lyrics={kind === "lyrics"}
              />
            </div>
            {paper && (
              <div className="relative" style={{ height: pageLayout.lastBlank + paper.marginBottom * MM }}>
                <span className="page-number">{pageLayout.pages}</span>
              </div>
            )}
          </div>
        </div>

        <div className={`${paper ? "mx-auto max-w-[42rem]" : ""} ${stage ? "stage-hide" : ""}`}>
          <p className="mt-16 text-xs leading-relaxed text-muted/80">
            {t("Seç ya da sağ tıkla: biçim, not, karakter, mekan, ülke…")} · <kbd className="font-sans">##</kbd>{" "}
            {t("ara başlık")} · <kbd className="font-sans">&gt;</kbd> {t("alıntı")} · <kbd className="font-sans">-</kbd>{" "}
            {t("liste")} · <kbd className="font-sans">Ctrl+S</kbd> {t("kaydet")}
          </p>
          {content.trim().length > 0 && <WritingInsights content={content} />}
          {words > 0 && <WritingNudge words={words} />}
          {footer && <div className="mt-10 border-t border-border/70 pt-5">{footer}</div>}
        </div>
      </main>
      {split !== "off" && (
        <SplitPane
          bookId={bookId}
          excludeChapterId={savedChapterId}
          layout={split}
          modes={playedModes}
          lang={poemLang}
          onClose={() => chooseSplit("off")}
        />
      )}
      </div>

      <NotesDrawer
        notes={notes}
        open={notesOpen}
        onClose={() => setNotesOpen(false)}
        onGo={(pos) => {
          setNotesOpen(false);
          editorRef.current?.goTo(pos);
        }}
      />
      {askPublish && (
        <PublishPrivateDialog
          kindLabel={cfg.label}
          onCancel={() => setAskPublish(false)}
          onChoose={(open, dontAskAgain) => void publishWith(open, dontAskAgain)}
        />
      )}
      {isOwner && (
        <EntityDrawer
          bookId={bookId}
          open={worldOpen}
          onClose={() => setWorldOpen(false)}
          openId={worldEntity}
          onOpenId={setWorldEntity}
        />
      )}
      {isOwner && book && (
        <StoryOverview
          book={book}
          chapterId={savedChapterId}
          chapterTitle={title}
          draftChapterSummary={draftChapterSummary}
          onDraftChapterSummaryChange={setDraftChapterSummary}
          open={overviewOpen}
          onClose={() => setOverviewOpen(false)}
        />
      )}
      {me && split !== "side" && !stage && (
        <SideBoards
          bookId={bookId}
          contentWidth={paper ? sheetWidth * scale : modes.zen ? 576 : lookApplies ? columnPx : 672}
          viewportWidth={viewportWidth}
          placement={look.boards}
          onOpenEntity={(id) => {
            if (isOwner) {
              setWorldEntity(id);
              setWorldOpen(true);
            } else window.open(`/world/${id}`, "_blank");
          }}
        />
      )}
      <HistoryDrawer
        chapterId={savedChapterId}
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onRestore={(version) => {
          setTitle(version.title);
          setContent(version.content);
          setEditorKey((key) => key + 1);
          setHistoryOpen(false);
        }}
      />
      {isOwner && (book?.kind === "diary" || book?.kind === "journal") && workDiaryOpen && (
        <div data-scroll-lock className="fixed inset-0 z-50 overflow-y-auto bg-ink/20 p-3 backdrop-blur-sm sm:p-8">
          <div className="mx-auto max-w-3xl">
            <div className="mb-3 flex justify-end">
              <button type="button" onClick={() => setWorkDiaryOpen(false)} className={`${buttonSecondary} ${buttonSmall} shadow-lg`}>
                {t("Kapat")}
              </button>
            </div>
            <WorkDiaryPanel bookId={bookId} />
          </div>
        </div>
      )}
      {(notesOpen || historyOpen || worldOpen || workDiaryOpen) && (
        <button
          type="button"
          aria-label={t("Kapat")}
          onClick={() => {
            setNotesOpen(false);
            setHistoryOpen(false);
            setWorldOpen(false);
            setWorkDiaryOpen(false);
          }}
          data-scroll-lock
          className="fixed inset-0 z-40 cursor-default bg-ink/10 backdrop-blur-[1px]"
        />
      )}
    </div>
  );
}
