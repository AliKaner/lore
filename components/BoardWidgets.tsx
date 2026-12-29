"use client";

import { ClassDialog, ClassMark } from "@/components/CharacterClasses";
import { classInk } from "@/convex/classColors";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { ExternalLink } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useI18n } from "@/lib/i18n";
import { useKindConfig } from "@/lib/localized";
import ChapterTree, { layoutGraph, laneColor } from "@/components/ChapterTree";
import { materialFor, swatchFor } from "@/components/BookCover";
import RelationsGraph from "@/components/entity/RelationsGraph";
import { useToast } from "@/components/Toaster";
import { buttonPrimary, buttonSmall, iconButton } from "@/lib/ui";

// Live cards for the side boards: they show what is already elsewhere in
// Booktions (the writing's timeline, its corkboard, today's goal), so the
// writer doesn't leave the page to look.

const shell = "rounded-xl border border-border bg-surface p-4";
// Cards never take the writer to another page: "Genişlet" grows the card
// where it stands (down the board), "Daralt" folds it back.
function Grow({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  return (
    <button type="button" aria-expanded={open} onClick={onToggle} className="normal-case tracking-normal text-accent hover:underline">
      {open ? t("Daralt ↑") : t("Genişlet ↓")}
    </button>
  );
}

const head = "mb-3 flex items-baseline justify-between gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted";

export function TimelineCard({ bookId }: { bookId: Id<"books"> }) {
  const { t, num } = useI18n();
  const events = useQuery(api.events.list, { bookId });
  const [open, setOpen] = useState(false);
  return (
    <div className={shell}>
      <p className={head}>
        {t("Zaman çizelgesi")}
        {events !== undefined && events.length > 8 && <Grow open={open} onToggle={() => setOpen(!open)} />}
      </p>
      {events === undefined ? null : events.length === 0 ? (
        <p className="text-xs text-muted">{t("Bu yazıya bağlı olay yok.")}</p>
      ) : (
        <ol className="relative flex flex-col gap-2 border-l border-border pl-3">
          {events.slice(0, open ? 200 : 8).map((event) => (
            <li key={event._id} className="relative text-sm leading-snug">
              <span aria-hidden="true" className="absolute -left-[1.06rem] top-1.5 h-2 w-2 rounded-full bg-caramel" />
              <span className="mr-1.5 font-display tabular-nums text-muted">{event.year === null ? "—" : num(event.year)}</span>
              {event.title}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const STATUS_DOT: Record<string, string> = {
  idea: "bg-accent",
  writing: "bg-caramel",
  revise: "bg-[#c0587a]",
  done: "bg-[#4f8f6a]",
};

export function PlanCard({ bookId }: { bookId: Id<"books"> }) {
  const { t } = useI18n();
  const cards = useQuery(api.planCards.list, { bookId });
  const [open, setOpen] = useState(false);
  return (
    <div className={shell}>
      <p className={head}>
        {t("Mantar pano")}
        {cards != null && cards.length > 10 && <Grow open={open} onToggle={() => setOpen(!open)} />}
      </p>
      {!cards || cards.length === 0 ? (
        <p className="text-xs text-muted">{t("Panoda kart yok.")}</p>
      ) : (
        <ol className="flex flex-col gap-1.5">
          {cards.slice(0, open ? 200 : 10).map((card, i) => (
            <li key={card._id} className="flex items-start gap-2 text-sm leading-snug">
              <span className="w-4 shrink-0 text-right text-[11px] tabular-nums text-muted">{i + 1}</span>
              <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[card.status]}`} />
              <span className={card.status === "done" ? "text-muted line-through decoration-1" : ""}>{card.title}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// The whole story map, opened over the writing screen: the writer looks at it
// and closes it, instead of being taken to the book's page.
function StoryMapButton({ bookId }: { bookId: Id<"books"> }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="normal-case tracking-normal text-accent hover:underline">
        {t("Aç →")}
      </button>
      {open && <StoryMapDialog bookId={bookId} onClose={() => setOpen(false)} />}
    </>
  );
}

function StoryMapDialog({ bookId, onClose }: { bookId: Id<"books">; onClose: () => void }) {
  const { t } = useI18n();
  const book = useQuery(api.books.get, { bookId });
  const cfg = useKindConfig(book);
  const chapters = useQuery(api.chapters.getTree, { bookId });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] flex items-start justify-center bg-ink/40 px-4 pt-[8vh] backdrop-blur-[2px]" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={cfg.mapLabel} className="menu-pop flex max-h-[84vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="font-display text-2xl">{cfg.mapLabel}</h2>
          <button type="button" onClick={onClose} aria-label={t("Kapat")} className={`${iconButton} text-lg leading-none`}>
            ×
          </button>
        </div>
        <div className="overflow-y-auto p-5">
          {chapters === undefined ? null : <ChapterTree chapters={chapters} bookId={bookId} newTab />}
          <p className="mt-4 text-xs text-muted">{t("Bir bölüme tıklarsan yeni sekmede açılır; yazdığın sayfa yerinde kalır.")}</p>
        </div>
      </div>
    </div>
  );
}

const ROW = 22;
const LANE = 9;
const PAD = 7;

// A compact git-log graph: the same lanes and lines as the book page's
// story map, shrunk to fit beside the editor. Only worth a card once a
// chapter has branched; otherwise the "pages" card below says it plainer.
export function BranchesCard({ bookId }: { bookId: Id<"books"> }) {
  const { t, num } = useI18n();
  const chapters = useQuery(api.chapters.getTree, { bookId });
  const rows = useMemo(() => layoutGraph(chapters ?? []), [chapters]);
  const shown = rows.slice(0, 12);
  const lanes = shown.length ? Math.max(...shown.map((r) => r.lane)) + 1 : 1;
  const width = PAD * 2 + (lanes - 1) * LANE;
  const x = (lane: number) => PAD + lane * LANE;
  const y = (row: number) => row * ROW + ROW / 2;
  const branchCount = rows.filter((r) => r.branchStart).length;

  return (
    <div className={shell}>
      <p className={head}>
        {t("Bölüm haritası")}
        <StoryMapButton bookId={bookId} />
      </p>
      {chapters === undefined ? null : shown.length === 0 ? (
        <p className="text-xs text-muted">{t("Henüz bölüm yok.")}</p>
      ) : (
        <div className="relative max-h-64 overflow-y-auto">
          <svg aria-hidden="true" className="absolute left-0 top-0" width={width} height={shown.length * ROW}>
            {shown.map((r, i) => {
              if (r.parentRow === null || r.parentRow >= shown.length) return null;
              const parent = rows[r.parentRow];
              const px = x(parent.lane);
              const py = y(r.parentRow);
              const cx = x(r.lane);
              const cy = y(i);
              const d =
                parent.lane === r.lane
                  ? `M${px},${py} V${cy}`
                  : `M${px},${py} C${px},${py + ROW * 0.6} ${cx},${py + ROW * 0.2} ${cx},${py + ROW * 0.8} V${cy}`;
              return <path key={r.chapter._id} d={d} fill="none" stroke={laneColor(r.lane)} strokeWidth={1.5} opacity={r.lane === 0 ? 1 : 0.55} />;
            })}
            {shown.map((r, i) => (
              <circle
                key={r.chapter._id}
                cx={x(r.lane)}
                cy={y(i)}
                r={r.lane === 0 ? 4 : 3}
                fill={r.chapter.status === "draft" ? "var(--surface)" : laneColor(r.lane)}
                stroke={laneColor(r.lane)}
                strokeWidth={1.5}
                opacity={r.lane === 0 ? 1 : 0.6}
              />
            ))}
          </svg>
          <ol>
            {shown.map((r) => (
              <li key={r.chapter._id} style={{ paddingLeft: width + 6, height: ROW }} className="flex items-center border-b border-border/50 pr-1 text-sm leading-none last:border-b-0">
                <Link href={`/book/${bookId}/chapter/${r.chapter._id}`} target="_blank" rel="noopener noreferrer" className={`min-w-0 flex-1 truncate hover:text-accent ${r.lane > 0 ? "italic text-muted" : ""}`}>
                  {r.chapter.title || t("(başlıksız bölüm)")}
                </Link>
              </li>
            ))}
          </ol>
        </div>
      )}
      {branchCount > 0 && <p className="mt-1.5 text-[11px] text-muted">{t("{n} dal", { n: num(branchCount) })}</p>}
    </div>
  );
}

// Every page so far, in reading order, tinted like this writing's own
// cover — a newsroom's grey for a column, cream paper for a poem file.
export function PagesCard({ bookId }: { bookId: Id<"books"> }) {
  const { t, num } = useI18n();
  const book = useQuery(api.books.get, { bookId });
  const cfg = useKindConfig(book);
  const chapters = useQuery(api.chapters.getTree, { bookId });
  const swatch = useMemo(
    () => swatchFor(materialFor(book?.kind, book?.genre), book?.title ?? ""),
    [book?.kind, book?.genre, book?.title],
  );
  // The main line only: each poem, song or chapter in reading order, not
  // the reader-written branches off it (those belong on the branch map).
  const pages = layoutGraph(chapters ?? [])
    .filter((r) => r.lane === 0)
    .map((r) => r.chapter);

  return (
    <div className={shell}>
      <p className={head}>
        {cfg.mapLabel}
        <StoryMapButton bookId={bookId} />
      </p>
      {chapters === undefined ? null : pages.length === 0 ? (
        <p className="text-xs text-muted">{t("Henüz sayfa yok.")}</p>
      ) : (
        <ol className="flex flex-col gap-1">
          {pages.slice(0, 12).map((page, i) => (
            <li key={page._id} className="flex items-center gap-2">
              <span aria-hidden="true" className="h-5 w-3.5 shrink-0 rounded-[2px]" style={{ background: swatch.bg, boxShadow: `inset -2px 0 0 ${swatch.spine}` }} />
              <Link href={`/book/${bookId}/chapter/${page._id}`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate text-sm leading-snug hover:text-accent">
                {page.title || t("({n}. sayfa)", { n: num(i + 1) })}
              </Link>
              {page.status === "draft" && <span className="shrink-0 text-[10px] text-muted">{t("taslak")}</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function localToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

// Sets the daily goal right here, instead of sending the writer to their desk.
function GoalSetter() {
  const { t } = useI18n();
  const showToast = useToast();
  const setGoals = useMutation(api.goals.setGoals);
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("500");
  async function save() {
    const goal = Math.round(Number(value));
    try {
      await setGoals({ writingGoal: goal });
      setEditing(false);
    } catch (err) {
      const message = err instanceof Error ? /Uncaught Error: ([^\n]+)/u.exec(err.message)?.[1] : null;
      showToast(message ? t(message) : t("Kaydedilemedi."));
    }
  }
  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="text-accent hover:underline">
        {t("Günlük hedef koy →")}
      </button>
    );
  }
  return (
    <form
      className="mt-1 flex items-center gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <input
        autoFocus
        type="number"
        min={1}
        value={value}
        onChange={(event) => setValue(event.target.value)}
        aria-label={t("Günlük kelime hedefi")}
        className="h-7 w-20 rounded-md border border-border bg-background px-2 text-xs tabular-nums outline-none focus:border-accent"
      />
      <button type="submit" className={`${buttonPrimary} ${buttonSmall} !h-7 !px-2.5`}>
        {t("Kaydet")}
      </button>
    </form>
  );
}

export function GoalCard() {
  const { t, num } = useI18n();
  const today = useMemo(() => localToday(), []);
  const summary = useQuery(api.goals.summary, { today });
  if (!summary) return <div className={shell} />;
  const goal = summary.writingGoal;
  const words = summary.today.words;
  const share = goal ? Math.min(1, words / goal) : 0;
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className={`${shell} flex items-center gap-3`}>
      <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0 -rotate-90" aria-hidden="true">
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--border)" strokeWidth="6" />
        <circle cx="32" cy="32" r={r} fill="none" stroke="var(--caramel)" strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - share)} />
      </svg>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">{t("Bugün")}</p>
        <p className="font-display text-xl tabular-nums">
          {num(words)}
          {goal ? <span className="text-sm text-muted"> / {num(goal)}</span> : null}
        </p>
        <div className="text-xs text-muted">
          {goal
            ? summary.writingStreak > 0
              ? t("{n} günlük seri", { n: summary.writingStreak })
              : t("kelime")
            : <GoalSetter />}
        </div>
      </div>
    </div>
  );
}

export function LinkCard({ itemId, title, url }: { itemId: Id<"boardItems">; title: string; url: string }) {
  const { t } = useI18n();
  const update = useMutation(api.boards.update);
  const [editing, setEditing] = useState(!url);
  const [draft, setDraft] = useState({ title, url });
  const href = /^https?:\/\//iu.test(url) ? url : url ? `https://${url}` : "";
  let host = "";
  try {
    host = href ? new URL(href).hostname.replace(/^www\./u, "") : "";
  } catch {
    host = url;
  }
  if (editing) {
    return (
      <form
        className={`${shell} flex flex-col gap-2.5`}
        onSubmit={(event) => {
          event.preventDefault();
          void update({ itemId, title: draft.title, text: draft.url });
          setEditing(false);
        }}
      >
        <input
          autoFocus
          value={draft.title}
          onChange={(event) => setDraft({ ...draft, title: event.target.value })}
          placeholder={t("Başlık (ör. 1930’lar Berlin haritası)")}
          className="bg-transparent text-sm outline-none placeholder:text-muted/60"
        />
        <input
          value={draft.url}
          onChange={(event) => setDraft({ ...draft, url: event.target.value })}
          placeholder="https://…"
          className="bg-transparent text-xs text-muted outline-none placeholder:text-muted/60"
        />
        <button type="submit" className={`${buttonPrimary} ${buttonSmall} self-end`}>
          {t("Kaydet")}
        </button>
      </form>
    );
  }
  return (
    <div className={shell}>
      <a href={href} target="_blank" rel="noreferrer noopener" className="block">
        <span className="block text-sm font-medium leading-snug hover:text-accent">{title || host}</span>
        <span className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted">
          <ExternalLink aria-hidden="true" className="h-3 w-3 shrink-0" />
          {host}
        </span>
      </a>
      <button type="button" onClick={() => setEditing(true)} className="link-draw mt-2 text-[11px] text-muted transition-colors hover:text-foreground">
        {t("Düzenle")}
      </button>
    </div>
  );
}

/* ---------- Who is in the writing, the character web, the world's timeline ---------- */

// The characters of this writing under their classes, then everything else
// named in it: tap one to open it.
export function CastCard({ bookId, onOpen }: { bookId: Id<"books">; onOpen: (id: Id<"entities">) => void }) {
  const { t, num } = useI18n();
  const entities = useQuery(api.entities.listForBook, { bookId });
  const [managing, setManaging] = useState(false);
  const shown = (entities ?? []).slice(0, 100);
  const characters = shown.filter((e) => e.kind === "character");
  const classes = [...new Map(characters.flatMap((e) => (e.class ? [[e.class._id, e.class] as const] : []))).values()].sort((a, b) => a.name.localeCompare(b.name));
  const groups = [
    ...classes.map((value) => ({ key: value._id as string, value, title: value.name, rows: characters.filter((e) => e.class?._id === value._id) })),
    { key: "none", value: null, title: classes.length > 0 ? t("Sınıfsız") : null, rows: characters.filter((e) => !e.class) },
    { key: "other", value: null, title: t("Diğer kayıtlar"), rows: shown.filter((e) => e.kind !== "character") },
  ].filter((group) => group.rows.length > 0);

  return (
    <div className={shell}>
      <p className={head}>
        {t("Karakter panosu")}
        {entities && entities.length > 0 && <span className="normal-case tracking-normal">{num(entities.length)}</span>}
      </p>
      {entities === undefined ? null : entities.length === 0 ? (
        <p className="text-xs text-muted">{t("Bu yazıda henüz adı geçen kayıt yok. Metinde bir ismi seçip kaydet.")}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {groups.map((group) => (
            <section key={group.key}>
              {group.title && (
                <h3 className="mb-1.5 flex min-w-0 items-center gap-1.5 text-xs font-medium">
                  {group.value && <ClassMark value={group.value} />}
                  <span className="min-w-0 break-words" style={{ color: classInk(group.value?.color) }}>{group.title}</span>
                </h3>
              )}
              <ul className="flex flex-wrap gap-1.5">
                {group.rows.map((entity) => (
                  <li key={entity._id} className="max-w-full">
                    <button
                      type="button"
                      onClick={() => onOpen(entity._id)}
                      title={entity.summary ?? entity.name}
                      className="inline-flex h-8 max-w-full items-center gap-2 overflow-hidden rounded-lg border border-border bg-background pr-2.5 text-xs hover:border-accent"
                    >
                      {entity.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={entity.coverUrl} alt="" className="w-8 shrink-0 self-stretch object-cover" loading="lazy" decoding="async" />
                      ) : group.value ? (
                        <ClassMark value={group.value} square className="w-8 self-stretch" />
                      ) : (
                        <span aria-hidden="true" className="inline-flex w-8 shrink-0 items-center justify-center self-stretch bg-accent-soft text-[11px] font-semibold">
                          {entity.name.slice(0, 1).toLocaleUpperCase("tr-TR")}
                        </span>
                      )}
                      <span className="truncate">{entity.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <button type="button" onClick={() => setManaging(true)} className="link-draw mt-3 text-[11px] text-muted transition-colors hover:text-foreground">
        {t("Sınıfları düzenle")}
      </button>
      {managing && <ClassDialog onClose={() => setManaging(false)} />}
    </div>
  );
}

// The web of relations between this writing's characters, small enough for
// the board; the full one opens from the link.
export function RelationsCard({ bookId, onOpen }: { bookId: Id<"books">; onOpen: (id: Id<"entities">) => void }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className={shell}>
      <p className={head}>
        {t("İlişki haritası")}
        <Grow open={open} onToggle={() => setOpen(!open)} />
      </p>
      <RelationsGraph
        bookId={bookId}
        onOpen={onOpen}
        height={open ? 520 : 220}
        empty={<p className="text-xs text-muted">{t("Karakterler arasında henüz ilişki yok. Bir karakterin sayfasından ekle.")}</p>}
      />
    </div>
  );
}

function WorldEvents({ worldId, title, all }: { worldId: Id<"worlds">; title: string; all: boolean }) {
  const { t, num } = useI18n();
  const events = useQuery(api.events.list, { worldId });
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium">{title}</p>
      {events === undefined ? null : events.length === 0 ? (
        <p className="text-xs text-muted">{t("Bu dünyada henüz olay yok.")}</p>
      ) : (
        <ol className="relative flex flex-col gap-2 border-l border-border pl-3">
          {events.slice(0, all ? 200 : 8).map((event) => (
            <li key={event._id} className="relative text-sm leading-snug">
              <span aria-hidden="true" className="absolute -left-[1.06rem] top-1.5 h-2 w-2 rounded-full bg-sapphire" />
              <span className="mr-1.5 font-display tabular-nums text-muted">{event.year === null ? "—" : num(event.year)}</span>
              {event.title}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// The timelines of the worlds this writing is linked to, so a writer sees
// what already happened in the universe while writing a scene.
export function WorldTimelineCard({ bookId }: { bookId: Id<"books"> }) {
  const { t } = useI18n();
  const worlds = useQuery(api.worlds.listForBook, { bookId });
  const [open, setOpen] = useState(false);
  return (
    <div className={shell}>
      <p className={head}>
        {t("Evren zaman çizelgesi")}
        {worlds !== undefined && worlds.length > 0 && <Grow open={open} onToggle={() => setOpen(!open)} />}
      </p>
      {worlds === undefined ? null : worlds.length === 0 ? (
        <p className="text-xs text-muted">{t("Bu yazı bir dünyaya bağlı değil. Yazı ayarlarından bir dünya bağla.")}</p>
      ) : (
        <div className="flex flex-col gap-3">
          {worlds.slice(0, open ? 20 : 3).map((world) => (
            <WorldEvents key={world._id} worldId={world._id} title={world.title} all={open} />
          ))}
        </div>
      )}
    </div>
  );
}
