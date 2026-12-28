"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import AiImageButton from "@/components/AiImageButton";
import { IMAGE_ACCEPT, KindGlyph, errorText, useImageUpload } from "@/components/entity/shared";
import { useToast } from "@/components/Toaster";
import { BranchesCard, CastCard, GoalCard, LinkCard, PagesCard, PlanCard, RelationsCard, TimelineCard, WorldTimelineCard } from "@/components/BoardWidgets";
import { PetCard } from "@/components/Pet";
import { NameStudio, NamesCard } from "@/components/NameFinder";
import { useT } from "@/lib/i18n";
import {
  Check,
  Files,
  GitBranch,
  GripVertical,
  Image as ImageIcon,
  Link2,
  ListTodo,
  Milestone,
  PawPrint,
  Pin,
  Plus,
  Share2,
  Sparkles,
  Target,
  Users,
  Globe2,
  Wand2,
  X,
} from "lucide-react";

type Card = FunctionReturnType<typeof api.boards.list>[number];
type Side = "left" | "right";
// Live views that mirror something elsewhere in the writing; adding a
// second one would just show the same thing twice, so the menu marks
// whichever of these are already on either board.
const SINGLETON_KINDS = ["timeline", "plan", "goal", "branches", "pages", "relations", "cast", "worldTimeline", "pet"] as const;

const lower = (text: string) => text.toLocaleLowerCase("tr-TR");

// A live view already sitting on one of the boards: shown with a check
// instead of hidden, since it's harmless (if pointless) to add again.
function Added({ kind, present }: { kind: (typeof SINGLETON_KINDS)[number]; present: Set<(typeof SINGLETON_KINDS)[number]> }) {
  if (!present.has(kind)) return null;
  return <Check aria-hidden="true" className="ml-auto h-3.5 w-3.5 shrink-0 text-accent" />;
}

/* ---------- Shown or tucked away, remembered on this device ---------- */

const KEY = "booktion:panolar";
const listeners = new Set<() => void>();
function readHidden() {
  try {
    return window.localStorage.getItem(KEY) === "gizli";
  } catch {
    return false;
  }
}
export function useBoardsHidden() {
  const hidden = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    readHidden,
    () => false,
  );
  function setHidden(next: boolean) {
    try {
      if (next) window.localStorage.setItem(KEY, "gizli");
      else window.localStorage.removeItem(KEY);
    } catch {}
    for (const listener of listeners) listener();
  }
  return [hidden, setHidden] as const;
}

/* ---------- Saving text a moment after typing stops ---------- */

function useDebounced<T>(save: (value: T) => void, delay = 600) {
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef<{ value: T } | null>(null);
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  });
  useEffect(
    () => () => {
      window.clearTimeout(timer.current);
      if (latest.current) saveRef.current(latest.current.value);
    },
    [],
  );
  return (value: T) => {
    latest.current = { value };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      latest.current = null;
      saveRef.current(value);
    }, delay);
  };
}

/* ---------- Cards ---------- */

// A card's two handles: a grip to drag it (up, down or across to the other
// board) and a cross to remove it. The grip also answers the arrow keys, so
// moving cards doesn't need a mouse.
function CardTools({
  card,
  onDragStart,
  onDragEnd,
}: {
  card: Card;
  onDragStart: (event: React.DragEvent<HTMLButtonElement>) => void;
  onDragEnd: () => void;
}) {
  const move = useMutation(api.boards.move);
  const remove = useMutation(api.boards.remove);
  const t = useT();
  const button =
    "inline-flex h-6 w-6 items-center justify-center rounded-md text-xs text-muted hover:bg-accent-soft hover:text-foreground";
  const keys = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" } as const;
  return (
    <div className="absolute right-1.5 top-1.5 z-10 flex gap-0.5 rounded-lg bg-surface/95 opacity-0 shadow-sm backdrop-blur transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
      <button
        type="button"
        draggable
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onKeyDown={(event) => {
          const to = keys[event.key as keyof typeof keys];
          if (!to) return;
          event.preventDefault();
          void move({ itemId: card._id, to });
        }}
        className={`${button} cursor-grab active:cursor-grabbing`}
        title={t("Sürükleyerek taşı")}
        aria-label={t("Kartı taşı: sürükle ya da ok tuşlarını kullan")}
      >
        <GripVertical aria-hidden="true" className="h-3.5 w-3.5" />
      </button>
      <button type="button" className={`${button} hover:text-red-700`} title={t("Kaldır")} aria-label={t("Kartı kaldır")} onClick={() => void remove({ itemId: card._id })}>
        <X aria-hidden="true" className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function NoteCard({ card }: { card: Card }) {
  const update = useMutation(api.boards.update);
  const [text, setText] = useState(card.text);
  const t = useT();
  const save = useDebounced((value: string) => void update({ itemId: card._id, text: value }));
  return (
    <div className="rounded-xl border border-caramel/40 bg-caramel-soft/70 p-4">
      <textarea
        value={text}
        autoFocus={card.text === ""}
        onChange={(event) => {
          setText(event.target.value);
          save(event.target.value);
        }}
        placeholder={t("Not al… (ör. Selin denizden korkar)")}
        aria-label={t("Not")}
        rows={2}
        className="w-full resize-none bg-transparent text-sm leading-relaxed outline-none [field-sizing:content] placeholder:text-muted/60"
      />
    </div>
  );
}

// One line of text that wraps and grows as it is written. The hidden copy
// gives the box its height, in every browser.
function WrapInput({ value, onChange, className, ...rest }: { value: string; onChange: (value: string) => void; className: string; placeholder?: string; "aria-label": string }) {
  return (
    <span className="grid min-w-0 flex-1">
      <span aria-hidden="true" className={`invisible col-start-1 row-start-1 whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${className}`}>
        {value || " "}{" "}
      </span>
      <textarea
        {...rest}
        value={value}
        rows={1}
        onChange={(event) => onChange(event.target.value.replace(/\n/gu, " "))}
        onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
        className={`col-start-1 row-start-1 w-full resize-none overflow-hidden bg-transparent outline-none [overflow-wrap:anywhere] ${className}`}
      />
    </span>
  );
}

function ChecklistCard({ card }: { card: Card }) {
  const update = useMutation(api.boards.update);
  const [title, setTitle] = useState(card.title);
  const [items, setItems] = useState(card.items);
  const [draft, setDraft] = useState("");
  const t = useT();
  const saveTitle = useDebounced((value: string) => void update({ itemId: card._id, title: value }));
  const saveItems = useDebounced((value: Card["items"]) => void update({ itemId: card._id, items: value }), 300);

  function change(next: Card["items"]) {
    setItems(next);
    saveItems(next);
  }
  const done = items.filter((i) => i.done).length;

  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex items-baseline gap-2 pr-14">
        <WrapInput
          value={title}
          onChange={(value) => {
            setTitle(value);
            saveTitle(value);
          }}
          placeholder={t("Yapılacaklar")}
          aria-label={t("Liste başlığı")}
          className="font-display text-lg leading-tight placeholder:text-foreground/70"
        />
        {items.length > 0 && <span className="shrink-0 text-[11px] tabular-nums text-muted">{done}/{items.length}</span>}
      </div>
      <ul className="mt-3 flex flex-col gap-1.5">
        {items.map((check, index) => (
          <li key={index} className="group/check flex items-start gap-2">
            <input
              type="checkbox"
              checked={check.done}
              onChange={() => change(items.map((c, i) => (i === index ? { ...c, done: !c.done } : c)))}
              aria-label={check.text}
              className="mt-1 accent-[var(--accent)]"
            />
            <WrapInput
              value={check.text}
              onChange={(value) => change(items.map((c, i) => (i === index ? { ...c, text: value } : c)))}
              aria-label={t("Madde")}
              className={`text-sm ${check.done ? "text-muted line-through" : ""}`}
            />
            <button
              type="button"
              aria-label={t("Maddeyi sil")}
              onClick={() => change(items.filter((_, i) => i !== index))}
              className="text-muted opacity-0 group-hover/check:opacity-100 focus:opacity-100 hover:text-red-700"
            >
              <X aria-hidden="true" className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!draft.trim()) return;
          change([...items, { text: draft.trim(), done: false }]);
          setDraft("");
        }}
        className="mt-2 flex items-center gap-2"
      >
        <Plus aria-hidden="true" className="h-3.5 w-3.5 text-muted" />
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={t("Madde ekle, ↵")}
          aria-label={t("Yeni madde")}
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted/60"
        />
      </form>
    </div>
  );
}

function EntityCard({ card, onOpenEntity }: { card: Card; onOpenEntity: (id: Id<"entities">) => void }) {
  const entity = card.entity;
  const t = useT();
  if (!entity) {
    return <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted">{t("Bu kayıt silinmiş.")}</div>;
  }
  return (
    <button
      type="button"
      onClick={() => onOpenEntity(entity._id)}
      className="block w-full overflow-hidden rounded-xl border border-border bg-surface text-left transition-colors hover:border-border-hover"
    >
      {entity.coverUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={entity.coverUrl} alt="" className="aspect-[5/3] w-full object-cover" loading="lazy" decoding="async" />
      )}
      <div className="p-4">
        <p className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
          <KindGlyph kind={entity.kind} />
          {t(entity.kindLabel)}
        </p>
        <p className="mt-1 break-words font-display text-xl leading-tight">{entity.name}</p>
        {entity.summary && <p className="mt-1 text-[13px] italic leading-snug text-muted">{entity.summary}</p>}
        {entity.facts.length > 0 && (
          <dl className="mt-2.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12px]">
            {entity.facts.map((fact) => (
              <div key={fact.label} className="contents">
                <dt className="text-muted">{t(fact.label)}</dt>
                <dd className="min-w-0 break-words">{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </button>
  );
}

// A click grows the picture in place (the board scrolls); another folds it back.
function ImageCard({ card }: { card: Card }) {
  const t = useT();
  const [big, setBig] = useState(false);
  if (!card.imageUrl) return null;
  return (
    <button
      type="button"
      aria-expanded={big}
      title={big ? t("Daralt ↑") : t("Genişlet ↓")}
      onClick={() => setBig(!big)}
      className={`block w-full overflow-hidden rounded-xl border border-border ${big ? "cursor-zoom-out" : "cursor-zoom-in"}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={card.imageUrl} alt="" className={`w-full ${big ? "h-auto" : "max-h-48 object-cover"}`} loading="lazy" decoding="async" />
    </button>
  );
}

/* ---------- Adding ---------- */

function AddMenu({ bookId, side, allCards, chapters }: { bookId: Id<"books">; side: Side; allCards: Card[]; chapters: boolean }) {
  const add = useMutation(api.boards.add);
  const upload = useImageUpload();
  const showToast = useToast();
  const [mode, setMode] = useState<"closed" | "menu" | "entity">("closed");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const mine = useQuery(api.entities.listMine, mode === "entity" ? {} : "skip");
  const boxRef = useRef<HTMLDivElement>(null);
  const t = useT();
  const present = new Set(
    allCards.map((card) => card.kind).filter((kind): kind is (typeof SINGLETON_KINDS)[number] => (SINGLETON_KINDS as readonly string[]).includes(kind)),
  );

  useEffect(() => {
    if (mode === "closed") return;
    const onDown = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setMode("closed");
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [mode]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      setMode("closed");
      setQuery("");
    } catch (err) {
      showToast(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const option =
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent-soft/50";
  const matches = (mine ?? []).filter((e) => !query || lower(e.name).includes(lower(query))).slice(0, 8);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        disabled={busy}
        onClick={() => setMode(mode === "closed" ? "menu" : "closed")}
        className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border-hover text-sm text-muted transition-[border-color,color,background-color,transform] duration-150 hover:border-accent hover:bg-accent-soft/30 hover:text-accent active:scale-[0.98] disabled:opacity-50"
      >
        {busy ? t("Ekleniyor…") : t("+ Panoya ekle")}
      </button>
      {mode !== "closed" && (
        <div className="menu-pop absolute inset-x-0 bottom-full z-20 mb-2 max-h-[60vh] overflow-y-auto rounded-2xl border border-border bg-surface p-1.5 shadow-[0_20px_40px_-20px_rgba(15,25,57,0.45)]" style={{ transformOrigin: "50% 100%" }}>
          {mode === "menu" ? (
            <>
              <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "note" }))}>
                <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-[3px] bg-caramel/70" /> {t("Not")}
              </button>
              <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "checklist" }))}>
                <ListTodo aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted" /> {t("Yapılacaklar")}
              </button>
              <button type="button" className={option} onClick={() => setMode("entity")}>
                <Sparkles aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-sapphire" /> {t("Evrenden bir kayıt")}
              </button>
              <div className="my-1.5 h-px bg-border" />
              <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "timeline" }))}>
                <Milestone aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-caramel" /> {t("Zaman çizelgesi")}
                <Added kind="timeline" present={present} />
              </button>
              <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "plan" }))}>
                <Pin aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-caramel" /> {t("Mantar pano")}
                <Added kind="plan" present={present} />
              </button>
              <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "goal" }))}>
                <Target aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted" /> {t("Bugünkü hedef")}
                <Added kind="goal" present={present} />
              </button>
              {chapters && (
                <>
                  <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "branches" }))}>
                    <GitBranch aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-sapphire" /> {t("Bölüm haritası")}
                    <Added kind="branches" present={present} />
                  </button>
                  <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "pages" }))}>
                    <Files aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted" /> {t("Sayfalar")}
                    <Added kind="pages" present={present} />
                  </button>
                </>
              )}
              <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "relations" }))}>
                <Share2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-sapphire" /> {t("İlişki haritası")}
                <Added kind="relations" present={present} />
              </button>
              <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "cast" }))}>
                <Users aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-sapphire" /> {t("Karakter panosu")}
                <Added kind="cast" present={present} />
              </button>
              <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "worldTimeline" }))}>
                <Globe2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-caramel" /> {t("Evren zaman çizelgesi")}
                <Added kind="worldTimeline" present={present} />
              </button>
              <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "pet" }))}>
                <PawPrint aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-caramel" /> {t("Evcil hayvan")}
                <Added kind="pet" present={present} />
              </button>
              <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "link" }))}>
                <Link2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted" /> {t("Kaynak bağlantısı")}
              </button>
              <button type="button" className={option} onClick={() => void run(() => add({ bookId, side, kind: "names" }))}>
                <Wand2 aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-sapphire" /> {t("İsim bulucu")}
              </button>
              <div className="my-1.5 h-px bg-border" />
              <label className={`${option} cursor-pointer`}>
                <ImageIcon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted" /> {t("Görsel")}
                <input
                  type="file"
                  accept={IMAGE_ACCEPT}
                  className="sr-only"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void run(async () => add({ bookId, side, kind: "image", storageId: await upload(file) }));
                  }}
                />
              </label>
              <AiImageButton subject="picture" variant="row" className={option} />
            </>
          ) : (
            <>
              <input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("Karakter, yer, ülke ara…")}
                aria-label={t("Evreninde ara")}
                className="mb-1.5 h-10 w-full rounded-lg border border-border bg-background px-3 text-sm outline-none transition-colors hover:border-border-hover focus:border-accent"
              />
              {mine === undefined ? null : matches.length === 0 ? (
                <p className="px-2.5 py-1.5 text-xs text-muted">{t("Evreninde böyle bir kayıt yok.")}</p>
              ) : (
                matches.map((entity) => (
                  <button
                    key={entity._id}
                    type="button"
                    className={option}
                    onClick={() => void run(() => add({ bookId, side, kind: "entity", entityId: entity._id }))}
                  >
                    <KindGlyph kind={entity.kind} />
                    <span className="truncate">{entity.name}</span>
                  </button>
                ))
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ---------- The boards ---------- */

function Board({
  side,
  cards,
  allCards,
  bookId,
  width,
  edge,
  dock,
  onOpenEntity,
  onHide,
  dragging,
  target,
  setDragging,
  setTarget,
  onDrop,
  chapters,
  inline,
}: {
  side: Side;
  cards: Card[];
  allCards: Card[];
  bookId: Id<"books">;
  width: number;
  // The gap between the window's edge and the board.
  edge: number;
  dock: Side;
  onOpenEntity: (id: Id<"entities">) => void;
  onHide: () => void;
  dragging: Id<"boardItems"> | null;
  target: DropTarget | null;
  setDragging: (id: Id<"boardItems"> | null) => void;
  setTarget: (target: DropTarget | null) => void;
  onDrop: () => void;
  chapters: boolean;
  // In the flow of the page (below the text) instead of fixed beside it.
  inline: boolean;
}) {
  const t = useT();
  const line = (beforeId: Id<"boardItems"> | null) => dragging !== null && target?.side === side && target.beforeId === beforeId;
  const [studioForId, setStudioForId] = useState<Id<"boardItems"> | null>(null);
  const studioCard = cards.find((card) => card._id === studioForId) ?? null;
  return (
    <aside
      aria-label={dock !== side ? t("Pano") : side === "left" ? t("Sol pano") : t("Sağ pano")}
      className={inline ? "flex w-full flex-col gap-3" : "fixed bottom-4 top-[4.75rem] z-30 flex flex-col gap-3"}
      style={inline ? undefined : { width, [dock]: edge }}
    >
      <div className="flex items-center justify-between px-1">
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
          {dock !== side ? t("Pano") : side === "left" ? t("Sol pano") : t("Sağ pano")}
        </p>
        <button type="button" onClick={onHide} className="link-draw text-[11px] text-muted transition-colors hover:text-foreground">
          {t("Panoları gizle")}
        </button>
      </div>
      <div
        data-stagger
        className={inline ? "grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0" : "-mx-1 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-1 pb-1 [scrollbar-width:thin]"}
        onDragOver={(event) => {
          if (!dragging) return;
          event.preventDefault();
          setTarget({ side, beforeId: null });
        }}
        onDrop={(event) => {
          if (!dragging) return;
          event.preventDefault();
          onDrop();
        }}
      >
        {cards.map((card, index) => (
          <div
            key={card._id}
            data-board-card
            className={`group relative transition-opacity ${dragging === card._id ? "opacity-40" : ""}`}
            onDragOver={(event) => {
              if (!dragging) return;
              event.preventDefault();
              event.stopPropagation();
              const box = event.currentTarget.getBoundingClientRect();
              const upper = event.clientY < box.top + box.height / 2;
              setTarget({ side, beforeId: upper ? card._id : (cards[index + 1]?._id ?? null) });
            }}
          >
            {line(card._id) && dragging !== card._id && (
              <span aria-hidden="true" className="pointer-events-none absolute -top-2 inset-x-0 h-0.5 rounded-full bg-caramel" />
            )}
            <CardTools
              card={card}
              onDragStart={(event) => {
                const el = event.currentTarget.closest("[data-board-card]");
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", card._id);
                if (el) event.dataTransfer.setDragImage(el, 24, 16);
                setDragging(card._id);
              }}
              onDragEnd={() => {
                setDragging(null);
                setTarget(null);
              }}
            />
            {card.kind === "note" && <NoteCard card={card} />}
            {card.kind === "checklist" && <ChecklistCard card={card} />}
            {card.kind === "entity" && <EntityCard card={card} onOpenEntity={onOpenEntity} />}
            {card.kind === "image" && <ImageCard card={card} />}
            {card.kind === "timeline" && <TimelineCard bookId={bookId} />}
            {card.kind === "plan" && <PlanCard bookId={bookId} />}
            {card.kind === "goal" && <GoalCard />}
            {card.kind === "branches" && chapters && <BranchesCard bookId={bookId} />}
            {card.kind === "pages" && chapters && <PagesCard bookId={bookId} />}
            {card.kind === "relations" && <RelationsCard bookId={bookId} onOpen={onOpenEntity} />}
            {card.kind === "cast" && <CastCard bookId={bookId} onOpen={onOpenEntity} />}
            {card.kind === "worldTimeline" && <WorldTimelineCard bookId={bookId} />}
            {card.kind === "pet" && <PetCard />}
            {card.kind === "link" && <LinkCard itemId={card._id} title={card.title ?? ""} url={card.text ?? ""} />}
            {card.kind === "names" && <NamesCard card={card} onOpen={() => setStudioForId(card._id)} />}
          </div>
        ))}
        {line(null) && <span aria-hidden="true" className="pointer-events-none -mt-1.5 h-0.5 shrink-0 rounded-full bg-caramel" />}
        {cards.length === 0 && (
          <p className="px-1 text-xs leading-relaxed text-muted/80">
            {side === "left"
              ? t("Notlarını, bölüm planını buraya koy.")
              : t("Karakterlerin, haritan, ilham görsellerin burada dursun.")}
          </p>
        )}
      </div>
      <AddMenu bookId={bookId} side={side} allCards={allCards} chapters={chapters} />
      {studioCard && <NameStudio card={studioCard} onClose={() => setStudioForId(null)} />}
    </aside>
  );
}

// Where a dragged card would land: in this board, before that card (or last).
type DropTarget = { side: Side; beforeId: Id<"boardItems"> | null };

const MIN_WIDTH = 210;
const MAX_WIDTH = 320;

// The boards beside the page, when the screen has room for them.
export default function SideBoards({
  bookId,
  contentWidth,
  viewportWidth,
  onOpenEntity,
  sides = ["left", "right"],
  reserved,
  chapters = true,
  inline = false,
  placement = "edges",
  offset,
  dock,
}: {
  bookId: Id<"books">;
  contentWidth: number;
  viewportWidth: number;
  onOpenEntity: (id: Id<"entities">) => void;
  // Which boards to show (a project page has the folders on its left).
  sides?: Side[];
  // A width the page keeps free for the boards, instead of the margins around the text.
  reserved?: number;
  // Whether the writing has chapters (a project has documents instead).
  chapters?: boolean;
  // Below the page rather than beside it, for screens with no room at the sides.
  inline?: boolean;
  // Out at the window's edges, or standing close beside the page.
  placement?: "paper" | "edges";
  // How far from the window's edge a board stands, when the page works that out itself.
  offset?: number;
  // Which window edge the board stands at, when that is not the side its cards belong to
  // (a project puts its board where the folders are not).
  dock?: Side;
}) {
  const [hidden, setHidden] = useBoardsHidden();
  const t = useT();
  const place = useMutation(api.boards.place);
  const [dragging, setDragging] = useState<Id<"boardItems"> | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const cards = useQuery(api.boards.list, hidden ? "skip" : { bookId });
  const room = reserved ?? (viewportWidth - contentWidth) / 2 - 48;
  if (!inline && room < MIN_WIDTH) return null;
  if (hidden && inline) {
    return (
      <button type="button" onClick={() => setHidden(false)} className="link-draw text-sm text-muted transition-colors hover:text-foreground">
        {t("Panoları göster")}
      </button>
    );
  }
  if (hidden) {
    return (
      <button
        type="button"
        onClick={() => setHidden(false)}
        className="fixed left-0 top-1/2 z-30 -translate-y-1/2 rounded-r-lg border border-l-0 border-border bg-surface px-1.5 py-3 text-[11px] text-muted shadow-sm [writing-mode:vertical-rl] hover:text-foreground"
      >
        {t("Panoları göster")}
      </button>
    );
  }
  if (cards === undefined) return null;
  const width = Math.min(MAX_WIDTH, room);
  const edge = Math.max(16, offset ?? (placement === "paper" ? (viewportWidth - contentWidth) / 2 - width - 16 : 16));
  return (
    <>
      {sides.map((side) => (
        <Board
          key={side}
          side={side}
          bookId={bookId}
          width={width}
          edge={edge}
          dock={dock ?? side}
          cards={cards.filter((card) => card.side === side)}
          allCards={cards}
          onOpenEntity={onOpenEntity}
          onHide={() => setHidden(true)}
          dragging={dragging}
          target={target}
          setDragging={setDragging}
          setTarget={setTarget}
          chapters={chapters}
          inline={inline}
          onDrop={() => {
            if (dragging && target && target.beforeId !== dragging) {
              void place({ itemId: dragging, side: target.side, beforeId: target.beforeId ?? undefined });
            }
            setDragging(null);
            setTarget(null);
          }}
        />
      ))}
    </>
  );
}
