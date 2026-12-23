"use client";

import { Trophy } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { BadgeId } from "@/convex/badges";
import { BadgeOwl } from "@/components/BadgeOwl";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { intlLocale, useI18n } from "@/lib/i18n";
import { buttonPrimary, buttonSecondary, buttonSmall, groupGap, iconButton, pillActive, pillInactive, rowWrap } from "@/lib/ui";

// What each badge looks like and says.
const INFO: Record<BadgeId, { icon: string; title: string; text: string }> = {
  firstWords: { icon: "✍️", title: "İlk kelimeler", text: "Yazmaya başladın." },
  firstChapter: {
    icon: "📄",
    title: "İlk bölüm",
    text: "Bir bölüm yayınladın.",
  },
  words1k: {
    icon: "🪶",
    title: "Bin kelime",
    text: "Bölümlerinde 1.000 kelime.",
  },
  words10k: {
    icon: "📚",
    title: "On bin kelime",
    text: "Bölümlerinde 10.000 kelime.",
  },
  words50k: {
    icon: "🏛️",
    title: "Elli bin kelime",
    text: "Bir roman uzunluğu: 50.000 kelime.",
  },
  words100k: {
    icon: "👑",
    title: "Yüz bin kelime",
    text: "Bölümlerinde 100.000 kelime.",
  },
  streak3: {
    icon: "🔥",
    title: "Üç gün üst üste",
    text: "Üç gün art arda yazdın.",
  },
  streak7: {
    icon: "🔥",
    title: "Bir hafta",
    text: "Yedi gün art arda yazdın.",
  },
  streak30: { icon: "☄️", title: "Bir ay", text: "Otuz gün art arda yazdın." },
  earlyBird: {
    icon: "🌅",
    title: "Erkenci",
    text: "Sabah 5 ile 8 arasında 500 kelime.",
  },
  nightOwl: {
    icon: "🦉",
    title: "Gece kuşu",
    text: "Gece 12 ile 4 arasında 500 kelime.",
  },
  firstReader: { icon: "👀", title: "İlk okur", text: "Biri bölümünü okudu." },
  readers25: {
    icon: "🎭",
    title: "Yirmi beş okur",
    text: "25 farklı kişi seni okudu.",
  },
  brancher: {
    icon: "🌿",
    title: "Dal yazarı",
    text: "Başkasının hikâyesine bir dal yazdın.",
  },
  betaReader: {
    icon: "🔎",
    title: "Beta okur",
    text: "Bir yazara metni hakkında not bıraktın.",
  },
  follower: { icon: "🤝", title: "İlk takipçi", text: "Biri seni takip etti." },
  followers10: {
    icon: "📣",
    title: "On takipçi",
    text: "On kişi seni takip ediyor.",
  },
  worldBuilder: {
    icon: "🗺️",
    title: "Dünya kurucu",
    text: "Evreninde 10 kayıt: karakter, yer, eşya…",
  },
  weaver: {
    icon: "🕸️",
    title: "Ağ örücü",
    text: "Karakterler arasında 5 ilişki kurdun.",
  },
  challenge: {
    icon: "🏆",
    title: "Ayın yazarı",
    text: "Bir aylık meydan okumayı tamamladın.",
  },
};

// The badge shelf on a profile: earned ones in colour; on your own profile
// the rest too, faded, with how far along you are.
export function BadgeShelf({ userId }: { userId: Id<"users"> }) {
  const data = useQuery(api.badges.forUser, { userId });
  const { t, num } = useI18n();
  if (!data || data.badges.length === 0) return null;
  const earned = data.badges.filter((b) => b.earned).length;
  return (
    <section className="mb-8 sm:mb-10">
      <h2 className="mb-3 flex items-baseline justify-between text-xs font-semibold uppercase tracking-[0.16em] text-muted">
        {t("Rozetler")}
        {data.mine && (
          <span className="font-normal normal-case tracking-normal">
            {t("{n}/{m} kazanıldı", {
              n: num(earned),
              m: num(data.badges.length),
            })}
          </span>
        )}
      </h2>
      <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 lg:grid-cols-5" data-stagger>
        {data.badges.map((b) => {
          const info = INFO[b.id];
          return (
            <li
              key={b.id}
              title={`${t(info.title)} — ${t(info.text)}`}
              className={`flex flex-col items-center rounded-2xl border px-2 py-3 text-center ${b.earned ? "border-caramel/50 bg-caramel-soft/40" : "border-border bg-surface text-muted"}`}
            >
              <span
                className={`flex h-[4.5rem] w-[4.5rem] items-center justify-center overflow-hidden rounded-2xl ${b.earned ? "bg-surface shadow-sm" : "bg-background"}`}
              >
                <BadgeOwl id={b.id} locked={!b.earned} className="h-full w-full" />
              </span>
              <span className="mt-1.5 text-xs font-medium leading-tight">
                {t(info.title)}
              </span>
              {!b.earned && b.need > 1 && (
                <span className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-border">
                  <span
                    className="block h-full rounded-full bg-caramel"
                    style={{ width: `${(b.have / b.need) * 100}%` }}
                  />
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

type BadgeData = NonNullable<FunctionReturnType<typeof api.badges.forUser>>;

// A badge opened up: what it is and how far along you are, and — on your own
// profile — whether it stands on show there.
function BadgeDialog({ data, startId, onClose }: { data: BadgeData; startId: BadgeId; onClose: () => void }) {
  const { t, num } = useI18n();
  const showToast = useToast();
  const setFeatured = useMutation(api.badges.setFeatured);
  const [selected, setSelected] = useState<BadgeId>(startId);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const earnedIds = data.badges.filter((b) => b.earned).map((b) => b.id);
  const shown: BadgeId[] = data.featured ?? earnedIds.slice(0, data.maxFeatured);
  const current = data.badges.find((b) => b.id === selected) ?? data.badges[0];
  if (!current) return null;
  const info = INFO[current.id];
  const pinned = shown.includes(current.id);
  const full = !pinned && shown.length >= data.maxFeatured;

  async function togglePinned() {
    setBusy(true);
    try {
      await setFeatured({ ids: pinned ? shown.filter((id) => id !== current.id) : [...shown, current.id] });
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-ink/45 p-0 sm:items-center sm:p-4" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("Rozetler")}
        onMouseDown={(event) => event.stopPropagation()}
        className="menu-pop max-h-[92dvh] w-full overflow-y-auto rounded-t-2xl border border-border bg-surface p-5 shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)] sm:max-w-xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-2xl">{t("Rozetler")}</h2>
          <button type="button" onClick={onClose} aria-label={t("Kapat")} className={`${iconButton} -mr-2 -mt-1 text-lg leading-none`}>
            ×
          </button>
        </div>

        <div className="mt-4 flex items-center gap-4 rounded-2xl border border-border bg-background/60 p-4">
          <span className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-surface shadow-sm">
            <BadgeOwl id={current.id} locked={!current.earned} className="h-full w-full" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl leading-tight">{t(info.title)}</p>
            <p className="mt-1 text-sm text-muted">{t(info.text)}</p>
            {current.earned ? (
              <p className="mt-2 text-xs font-semibold uppercase tracking-[0.14em] text-accent">{t("Kazanıldı")}</p>
            ) : (
              <div className="mt-2">
                <div className="h-1.5 overflow-hidden rounded-full bg-border">
                  <div className="h-full rounded-full bg-caramel" style={{ width: `${(current.have / current.need) * 100}%` }} />
                </div>
                <p className="mt-1 text-xs text-muted tabular-nums">
                  {num(current.have)} / {num(current.need)}
                </p>
              </div>
            )}
            {data.mine && current.earned && (
              <button
                type="button"
                disabled={busy || full}
                onClick={() => void togglePinned()}
                className={`${pinned ? buttonSecondary : buttonPrimary} ${buttonSmall} mt-3`}
              >
                {pinned ? t("Profilden kaldır") : t("Profilde göster")}
              </button>
            )}
            {data.mine && full && (
              <p className="mt-1.5 text-xs text-muted">{t("Profilde en fazla {n} rozet durabilir.", { n: num(data.maxFeatured) })}</p>
            )}
          </div>
        </div>

        {data.mine && (
          <p className="mt-4 text-xs text-muted">
            {t("Profilinde duracak rozetleri seç ({n}/{m}). Bir rozete tıklayınca ayrıntısını görürsün.", {
              n: num(shown.length),
              m: num(data.maxFeatured),
            })}
          </p>
        )}
        <ul className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-5">
          {data.badges.map((b) => (
            <li key={b.id}>
              <button
                type="button"
                onClick={() => setSelected(b.id)}
                aria-pressed={selected === b.id}
                title={t(INFO[b.id].title)}
                className={`relative flex w-full items-center justify-center overflow-hidden rounded-xl border p-1 transition-colors ${
                  selected === b.id ? "border-accent bg-accent-soft/50" : b.earned ? "border-caramel/50 bg-caramel-soft/40 hover:border-accent" : "border-border bg-background hover:border-border-hover"
                }`}
              >
                <BadgeOwl id={b.id} locked={!b.earned} className="aspect-square w-full" />
                {shown.includes(b.id) && (
                  <span aria-hidden="true" className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full bg-accent ring-2 ring-surface" />
                )}
              </button>
            </li>
          ))}
        </ul>
        {data.mine && (
          <p className="mt-4 text-right text-xs">
            <Link href="/badges" className="font-medium text-accent hover:text-accent-hover">
              {t("Rozetlerin →")}
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}

// A quieter badge shelf: the ones on show, as a stack of overlapping circles
// — for a sidebar, not the main column. Tap a badge to read about it; on your
// own profile that is also where you pick which ones stand here.
export function BadgeStack({ userId }: { userId: Id<"users"> }) {
  const data = useQuery(api.badges.forUser, { userId });
  const { t, num } = useI18n();
  const [openId, setOpenId] = useState<BadgeId | null>(null);
  if (!data) return null;
  const earned = data.badges.filter((b) => b.earned);
  // Someone else's empty shelf is nothing to show; your own always has a way in.
  if (earned.length === 0 && !data.mine) return null;
  const shown = data.featured ?? earned.slice(0, data.maxFeatured).map((b) => b.id);
  return (
    <div>
      <p className="mb-3 flex items-baseline justify-between gap-3 text-xs font-semibold uppercase tracking-[0.16em] text-muted">
        <span>
          {t("Rozetler")} <span className="font-normal normal-case tracking-normal text-muted/70">· {num(earned.length)}</span>
        </span>
        {data.mine && (
          <button
            type="button"
            onClick={() => setOpenId((shown[0] ?? data.badges[0]?.id) ?? null)}
            className="font-medium normal-case tracking-normal text-accent transition-colors hover:text-accent-hover"
          >
            {t("Düzenle")}
          </button>
        )}
      </p>
      {shown.length === 0 && (
        <p className="text-sm text-muted">
          {earned.length === 0 ? t("Henüz rozet kazanmadın. Yazdıkça ve okudukça açılır.") : t("Profilinde gösterilen rozet yok.")}
        </p>
      )}
      <div className="flex flex-wrap">
        {shown.map((id, i) => {
          const info = INFO[id];
          return (
            <button
              type="button"
              key={id}
              onClick={() => setOpenId(id)}
              title={`${t(info.title)} — ${t(info.text)}`}
              aria-label={t(info.title)}
              style={{ zIndex: shown.length - i }}
              className={`flex h-12 w-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-surface bg-caramel-soft shadow-sm transition-transform hover:z-10 hover:-translate-y-1 ${
                i > 0 ? "-ml-3" : ""
              }`}
            >
              <BadgeOwl id={id} className="h-full w-full" />
            </button>
          );
        })}
      </div>
      {data.mine && (
        <Link href="/badges" className="link-draw mt-3 inline-block text-xs font-medium text-accent hover:text-accent-hover">
          {t("Rozetlerin →")}
        </Link>
      )}
      {openId && <BadgeDialog data={data} startId={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

// On the desk: a toast the first time a badge shows up as earned. The first
// visit only remembers what is already there.
export function NewBadgeToaster({ userId }: { userId: Id<"users"> }) {
  const data = useQuery(api.badges.forUser, { userId });
  const showToast = useToast();
  const { t } = useI18n();
  useEffect(() => {
    if (!data) return;
    const key = `booktion:rozetler:${userId}`;
    const earned = data.badges.filter((b) => b.earned).map((b) => b.id);
    try {
      const raw = window.localStorage.getItem(key);
      const seen = new Set<string>(raw ? JSON.parse(raw) : earned);
      for (const id of earned)
        if (!seen.has(id))
          showToast(
            t("Yeni rozet: {name} {icon}", {
              name: t(INFO[id].title),
              icon: INFO[id].icon,
            }),
            "success",
          );
      window.localStorage.setItem(key, JSON.stringify(earned));
    } catch {
      // No storage: no toasts.
    }
  }, [data, userId, showToast, t]);
  return null;
}

function thisMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

// The month's writing challenge on the desk.
export function ChallengeCard({ showLink = true }: { showLink?: boolean }) {
  const [month] = useState(thisMonth);
  const data = useQuery(api.badges.challenge, { month });
  const join = useMutation(api.badges.joinChallenge);
  const leave = useMutation(api.badges.leaveChallenge);
  const showToast = useToast();
  const { t, num, locale } = useI18n();
  const [choosing, setChoosing] = useState(false);

  const { monthName, daysLeft } = useMemo(() => {
    const [y, m] = month.split("-").map(Number);
    const last = new Date(y, m, 0).getDate();
    return {
      monthName: new Date(y, m - 1, 1).toLocaleDateString(intlLocale(locale), {
        month: "long",
      }),
      daysLeft: Math.max(1, last - new Date().getDate() + 1),
    };
  }, [month, locale]);

  if (!data) return null;

  async function pick(target: number) {
    try {
      await join({ month, target });
      setChoosing(false);
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  const targets = (
    <div className={`${rowWrap} mt-3`}>
      {data.targets.map((target) => (
        <button
          key={target}
          type="button"
          onClick={() => void pick(target)}
          className={`${data.target === target ? pillActive : pillInactive} tabular-nums hover:!border-accent`}
        >
          {t("{n} kelime", { n: num(target) })}
        </button>
      ))}
    </div>
  );

  if (data.target === null || choosing) {
    return (
      <section className={`${groupGap} rounded-2xl border border-border bg-surface px-5 py-4`}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="inline-flex items-center gap-2 font-display text-xl">
            <Trophy aria-hidden="true" className="h-4 w-4 text-caramel" />
            {t("{month} meydan okuması", { month: monthName })}
          </p>
          {data.participants > 0 && (
            <span className="text-xs text-muted">
              {t("{n} yazar katıldı", { n: num(data.participants) })}
            </span>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">
          {t(
            "Bu ay için bir kelime hedefi seç. Ay bitmeden tamamlarsan “Ayın yazarı” rozetini kazanırsın.",
          )}
        </p>
        {targets}
      </section>
    );
  }

  const done = data.words >= data.target;
  const left = Math.max(0, data.target - data.words);
  const pace = Math.ceil(left / daysLeft);
  return (
    <section
      className={`${groupGap} rounded-2xl border px-5 py-4 ${done ? "border-caramel/60 bg-caramel-soft/40" : "border-border bg-surface"}`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="inline-flex items-center gap-2 font-display text-xl">
          <Trophy aria-hidden="true" className="h-4 w-4 text-caramel" />
          {t("{month} meydan okuması", { month: monthName })}
        </p>
        <span className="text-xs text-muted">
          {t("{n} yazar katıldı", { n: num(data.participants) })} ·{" "}
          <button
            type="button"
            onClick={() => setChoosing(true)}
            className="underline decoration-dotted underline-offset-4 hover:text-foreground"
          >
            {t("Hedefi değiştir")}
          </button>{" "}
          ·{" "}
          <button
            type="button"
            onClick={() => void leave({ month })}
            className="underline decoration-dotted underline-offset-4 hover:text-foreground"
          >
            {t("Ayrıl")}
          </button>
        </span>
      </div>
      <div className="mt-3 h-3 overflow-hidden rounded-full bg-background">
        <div
          className={`h-full rounded-full ${done ? "bg-caramel" : "bg-sapphire"}`}
          style={{
            width: `${Math.min(100, (data.words / data.target) * 100)}%`,
          }}
        />
      </div>
      <p className="mt-2 flex flex-wrap justify-between gap-2 text-sm">
        <span className="tabular-nums">
          <span className="font-medium">{num(data.words)}</span> /{" "}
          {num(data.target)} {t("kelime")}
        </span>
        <span className="text-muted">
          {done
            ? t("Tamamladın! “Ayın yazarı” rozeti senin.")
            : t("Ayın bitmesine {d} gün; günde ~{n} kelime yeter.", {
                d: num(daysLeft),
                n: num(pace),
              })}
        </span>
      </p>
      {showLink && (
        <p className="mt-1 text-xs text-muted">
          <Link
            href="/badges"
            className="underline decoration-dotted underline-offset-4 hover:text-foreground"
          >
            {t("Rozetlerin →")}
          </Link>
        </p>
      )}
    </section>
  );
}
