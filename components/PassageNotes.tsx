"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { timeAgo, useNow } from "@/lib/useNow";

// Notes on passages, for a writing's writers and its beta readers: select
// words, leave a note; noted words are tinted in the text (CSS highlights,
// so the page itself is never changed), and the notes are listed below.

type Note = NonNullable<FunctionReturnType<typeof api.beta.forChapter>>["notes"][number];

const FOCUS_EVENT = "booktions:note-focus";
const HIGHLIGHT = "booktions-note";
const HIGHLIGHT_ACTIVE = "booktions-note-active";

function surface(container: HTMLElement | null) {
  return container?.querySelector<HTMLElement>(".ProseMirror") ?? null;
}

// The text nodes of the page and, for each non-space character, where it is:
// quotes are matched ignoring spaces and line breaks.
function textMap(root: HTMLElement) {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n as Text);
  let flat = "";
  const at: { node: Text; offset: number }[] = [];
  for (const node of nodes) {
    const text = node.data;
    for (let i = 0; i < text.length; i++) {
      if (/\s/u.test(text[i])) continue;
      flat += text[i];
      at.push({ node, offset: i });
    }
  }
  return { flat, at };
}

const squash = (s: string) => s.replace(/\s+/gu, "");

// Where a note's words are: the occurrence whose preceding text matches what
// was before them when the note was left, else the first.
function locate(map: ReturnType<typeof textMap>, note: { quote: string; before: string }) {
  const q = squash(note.quote);
  if (!q) return null;
  const before = squash(note.before);
  let best = -1;
  for (let i = map.flat.indexOf(q); i >= 0; i = map.flat.indexOf(q, i + 1)) {
    if (best < 0) best = i;
    if (before && map.flat.slice(Math.max(0, i - before.length), i) === before) {
      best = i;
      break;
    }
  }
  if (best < 0) return null;
  const start = map.at[best];
  const end = map.at[best + q.length - 1];
  const range = document.createRange();
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset + 1);
  return range;
}

type CSSHighlights = { set(name: string, h: unknown): void; delete(name: string): void };
const highlights = () => (typeof CSS !== "undefined" && "highlights" in CSS ? (CSS as unknown as { highlights: CSSHighlights }).highlights : null);
const Highlight = () => (typeof window !== "undefined" ? (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight : undefined);

// Inside the reading column: the "add a note" button on a selection, the
// composer, and the tint on noted words.
export function NoteLayer({ container, chapterId }: { container: RefObject<HTMLElement | null>; chapterId: Id<"chapters"> }) {
  const data = useQuery(api.beta.forChapter, { chapterId });
  const add = useMutation(api.beta.addNote);
  const showToast = useToast();
  const { t } = useI18n();
  const [pick, setPick] = useState<{ quote: string; before: string; top: number; left: number } | null>(null);
  const [writing, setWriting] = useState(false);
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const ranges = useRef<{ id: Id<"notes">; range: Range }[]>([]);
  const layer = useRef<HTMLDivElement>(null);
  const enabled = !!data;

  // A selection inside the text offers a note.
  useEffect(() => {
    if (!enabled) return;
    const onUp = (event: Event) => {
      // Clicks and typing in the note box itself are not a new selection.
      if (layer.current?.contains(event.target as Node)) return;
      window.setTimeout(() => {
        const root = surface(container.current);
        const box = container.current;
        const sel = window.getSelection();
        if (!root || !box || !sel || sel.isCollapsed || sel.rangeCount === 0) {
          if (!writing) setPick(null);
          return;
        }
        const range = sel.getRangeAt(0);
        if (!root.contains(range.commonAncestorContainer)) return;
        const quote = sel.toString().replace(/\s+/gu, " ").trim();
        if (!quote || quote.length > 400) return;
        const head = document.createRange();
        head.setStart(root, 0);
        head.setEnd(range.startContainer, range.startOffset);
        const rect = range.getBoundingClientRect();
        const base = box.getBoundingClientRect();
        setPick({ quote, before: head.toString().slice(-60), top: rect.top - base.top, left: rect.left - base.left + rect.width / 2 });
        setWriting(false);
      }, 0);
    };
    document.addEventListener("mouseup", onUp);
    document.addEventListener("keyup", onUp);
    return () => {
      document.removeEventListener("mouseup", onUp);
      document.removeEventListener("keyup", onUp);
    };
  }, [enabled, container, writing]);


  // Tint the noted words; keep it right as the page re-renders.
  useEffect(() => {
    const root = surface(container.current);
    if (!root || !data) return;
    const paint = () => {
      const registry = highlights();
      const H = Highlight();
      if (!registry || !H) return;
      const map = textMap(root);
      ranges.current = data.notes
        .filter((n) => !n.resolved)
        .map((n) => ({ id: n._id, range: locate(map, n) }))
        .filter((r): r is { id: Id<"notes">; range: Range } => r.range !== null);
      registry.set(HIGHLIGHT, new H(...ranges.current.map((r) => r.range)));
    };
    paint();
    let frame = 0;
    const observer = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(paint);
    });
    observer.observe(root, { subtree: true, childList: true, characterData: true });
    // Clicking tinted words shows their note.
    const onClick = (event: MouseEvent) => {
      if (!window.getSelection()?.isCollapsed) return;
      const doc = document as Document & { caretPositionFromPoint?: (x: number, y: number) => { offsetNode: Node; offset: number } | null };
      const pos = doc.caretPositionFromPoint
        ? doc.caretPositionFromPoint(event.clientX, event.clientY)
        : (() => {
            const r = document.caretRangeFromPoint?.(event.clientX, event.clientY);
            return r ? { offsetNode: r.startContainer, offset: r.startOffset } : null;
          })();
      if (!pos) return;
      const hit = ranges.current.find((r) => r.range.isPointInRange(pos.offsetNode, pos.offset));
      if (hit) window.dispatchEvent(new CustomEvent(FOCUS_EVENT, { detail: hit.id }));
    };
    root.addEventListener("click", onClick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      root.removeEventListener("click", onClick);
      highlights()?.delete(HIGHLIGHT);
    };
  }, [container, data]);

  if (!data || !pick) return null;

  async function save() {
    if (!pick || !body.trim()) return;
    setSaving(true);
    try {
      await add({ chapterId, quote: pick.quote, before: pick.before, body });
      setBody("");
      setWriting(false);
      setPick(null);
      window.getSelection()?.removeAllRanges();
      showToast(t("Not bırakıldı."), "success");
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div ref={layer} className="absolute z-30" style={{ top: pick.top, left: pick.left }}>
      {!writing ? (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setWriting(true)}
          className="-translate-x-1/2 -translate-y-[calc(100%+8px)] whitespace-nowrap rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-on-ink shadow-lg"
        >
          ✎ {t("Not ekle")}
        </button>
      ) : (
        <div className="menu-pop w-[min(20rem,80vw)] -translate-x-1/2 -translate-y-[calc(100%+8px)] rounded-xl border border-border bg-surface p-3 shadow-[0_20px_50px_-24px_rgba(15,25,57,0.6)]">
          <p className="line-clamp-2 border-l-2 border-caramel pl-2 text-xs italic text-muted">{pick.quote}</p>
          <textarea
            autoFocus
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void save();
              if (e.key === "Escape") setWriting(false);
            }}
            rows={3}
            placeholder={t("Bu kısım hakkında ne düşünüyorsun?")}
            className="mt-2 w-full resize-none rounded-md border border-border bg-background px-2.5 py-2 text-sm outline-none focus:border-accent"
          />
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" onClick={() => (setWriting(false), setPick(null))} className="px-2 text-sm text-muted hover:text-foreground">
              {t("Vazgeç")}
            </button>
            <button
              type="button"
              disabled={saving || !body.trim()}
              onClick={() => void save()}
              className="rounded-full bg-accent px-3 py-1 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-45"
            >
              {t("Notu bırak")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Below the chapter: the notes, for writers to work through.
export function NotesList({ container, chapterId }: { container: RefObject<HTMLElement | null>; chapterId: Id<"chapters"> }) {
  const data = useQuery(api.beta.forChapter, { chapterId });
  const resolve = useMutation(api.beta.resolveNote);
  const remove = useMutation(api.beta.removeNote);
  const showToast = useToast();
  const { t, num, locale } = useI18n();
  const now = useNow();
  const [active, setActive] = useState<Id<"notes"> | null>(null);
  const [showResolved, setShowResolved] = useState(false);

  useEffect(() => {
    const onFocus = (event: Event) => {
      const id = (event as CustomEvent<Id<"notes">>).detail;
      setActive(id);
      document.getElementById(`note-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    };
    window.addEventListener(FOCUS_EVENT, onFocus);
    return () => window.removeEventListener(FOCUS_EVENT, onFocus);
  }, []);

  // Shows a note's place in the text.
  function reveal(note: Note) {
    const root = surface(container.current);
    if (!root) return;
    const range = locate(textMap(root), note);
    if (!range) {
      showToast(t("Bu notun yeri metinde artık bulunamadı; metin değişmiş olabilir."));
      return;
    }
    (range.startContainer.parentElement ?? root).scrollIntoView({ behavior: "smooth", block: "center" });
    const registry = highlights();
    const H = Highlight();
    if (registry && H) {
      registry.set(HIGHLIGHT_ACTIVE, new H(range));
      window.setTimeout(() => registry.delete(HIGHLIGHT_ACTIVE), 2400);
    }
    setActive(note._id);
  }

  async function act(run: () => Promise<unknown>) {
    try {
      await run();
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  if (!data || data.notes.length === 0) {
    return data ? (
      <p className="mt-10 rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted">
        {t("Metinden birkaç kelime seç, “Not ekle” ile o kısım hakkında not bırak.")}
      </p>
    ) : null;
  }

  const open = data.notes.filter((n) => !n.resolved);
  const done = data.notes.filter((n) => n.resolved);
  const shown = [...open, ...(showResolved ? done : [])].sort((a, b) => a.createdAt - b.createdAt);

  return (
    <section className="mt-12">
      <h2 className="flex items-baseline justify-between border-b border-border pb-2 font-display text-2xl">
        {data.writer ? t("Okur notları") : t("Notların")}
        <span className="font-sans text-sm text-muted">
          {t("{n} açık", { n: num(open.length) })}
          {done.length > 0 && (
            <button type="button" onClick={() => setShowResolved((s) => !s)} className="ml-3 underline decoration-dotted underline-offset-4 hover:text-foreground">
              {showResolved ? t("Çözülenleri gizle") : t("{n} çözüldü", { n: num(done.length) })}
            </button>
          )}
        </span>
      </h2>
      <ul className="mt-3 flex flex-col gap-3">
        {shown.map((note) => (
          <li
            key={note._id}
            id={`note-${note._id}`}
            className={`rounded-xl border px-4 py-3 transition-colors ${active === note._id ? "border-accent bg-accent-soft/30" : "border-border bg-surface"} ${note.resolved ? "opacity-60" : ""}`}
          >
            <button type="button" onClick={() => reveal(note)} className="block w-full text-left">
              <span className="line-clamp-2 border-l-2 border-caramel pl-2 text-sm italic text-muted hover:text-foreground">{note.quote}</span>
            </button>
            <p className="mt-2 whitespace-pre-wrap text-[15px] leading-relaxed">{note.body}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
              <span className="font-medium text-foreground/80">{note.name ? `@${note.name}` : t("Silinmiş hesap")}</span>
              {now > 0 && <span>{timeAgo(note.createdAt, now, locale)}</span>}
              <span className="ml-auto flex gap-3">
                {data.writer && (
                  <button type="button" onClick={() => void act(() => resolve({ noteId: note._id, resolved: !note.resolved }))} className="hover:text-foreground">
                    {note.resolved ? t("Yeniden aç") : t("Çözüldü")}
                  </button>
                )}
                {(note.mine || data.writer) && (
                  <button type="button" onClick={() => void act(() => remove({ noteId: note._id }))} className="hover:text-red-700">
                    {t("Sil")}
                  </button>
                )}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
