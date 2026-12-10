"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Bell } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { useI18n } from "@/lib/i18n";
import { timeAgo, useNow } from "@/lib/useNow";
import { iconButton } from "@/lib/ui";
import { ContentBadges } from "@/components/AdultGate";

type Item = FunctionReturnType<typeof api.notifications.list>[number];

// Where a notification leads.
function hrefOf(n: Item) {
  if (n.kind === "support") return "/support";
  if (n.kind === "invite") return "/my-writing";
  if (n.kind === "groupInvite") return "/groups";
  if (n.groupId) return `/groups/${n.groupId}`;
  if (n.kind === "follow") return `/profile/${n.actorId}`;
  if (n.chapterId && n.bookId) return `/book/${n.bookId}/chapter/${n.chapterId}`;
  if (n.bookId) return `/book/${n.bookId}`;
  return `/profile/${n.actorId}`;
}

// The accent of each kind, on the little mark beside the name.
const TONE: Record<Item["kind"], string> = {
  branch: "bg-sapphire",
  newChapter: "bg-accent",
  comment: "bg-caramel",
  proposal: "bg-caramel-strong",
  proposalMerged: "bg-[#4f8f6a]",
  proposalClosed: "bg-muted",
  member: "bg-[#c0587a]",
  invite: "bg-[#c0587a]",
  follow: "bg-[#4f8f6a]",
  note: "bg-caramel",
  betaJoined: "bg-sapphire",
  support: "bg-caramel",
  branchHidden: "bg-muted",
  groupInvite: "bg-[#c0587a]",
  groupJoined: "bg-[#4f8f6a]",
  groupBook: "bg-sapphire",
};

function useMessage() {
  const { t } = useI18n();
  return (n: Item) => {
    const book = n.bookTitle ?? "";
    const chapter = n.chapterTitle ?? "";
    const group = n.groupName ?? "";
    switch (n.kind) {
      case "branch":
        return t("“{book}” yazına yeni bir dal ekledi: “{chapter}”", { book, chapter });
      case "newChapter":
        return t("yeni bir bölüm yayınladı: “{chapter}” · {book}", { book, chapter });
      case "comment":
        return n.chapterId ? t("“{chapter}” bölümüne yorum yaptı", { chapter }) : t("“{book}” yazına yorum yaptı", { book });
      case "proposal":
        return t("“{chapter}” bölümün için bir değişiklik önerdi", { chapter });
      case "proposalMerged":
        return t("“{chapter}” için önerini metne ekledi", { chapter });
      case "proposalClosed":
        return t("“{chapter}” için önerini kapattı", { chapter });
      case "member":
        return t("seni “{book}” yazısına ortak yazar olarak ekledi", { book });
      case "invite":
        return t("seni “{book}” yazısına ortak yazar olmaya davet etti", { book });
      case "follow":
        return t("seni takip etmeye başladı");
      case "note":
        return t("“{chapter}” bölümüne bir not bıraktı", { chapter });
      case "betaJoined":
        return t("“{book}” yazına beta okur olarak katıldı", { book });
      case "support":
        return t("mesajını yanıtladı");
      case "branchHidden":
        return t("“{chapter}” dalını yazının sahibi gizledi", { chapter });
      case "groupInvite":
        return t("seni “{group}” okuma grubuna davet etti", { group });
      case "groupJoined":
        return t("“{group}” okuma grubuna katıldı", { group });
      case "groupBook":
        return t("“{group}” grubuyla “{book}” yazısını paylaştı", { group, book });
    }
  };
}

// The bell in the header: how many are new, and the latest ones in a panel.
// Opening one marks it read; the panel can mark them all.
export default function NotificationBell() {
  const unread = useQuery(api.notifications.unreadCount) ?? 0;
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={unread > 0 ? t("Bildirimler ({n} yeni)", { n: unread }) : t("Bildirimler")}
        onClick={() => setOpen((o) => !o)}
        className={`${iconButton} group relative ${open ? "!bg-accent-soft/70 !text-foreground" : ""}`}
      >
        <Bell aria-hidden="true" className="h-[18px] w-[18px] origin-[50%_15%] transition-transform duration-300 ease-out group-hover:rotate-[16deg]" />
        {unread > 0 && (
          <span className="absolute -right-0.5 -top-0.5 inline-flex min-w-[18px] items-center justify-center rounded-full bg-[#c2410c] px-1 text-[10px] font-semibold leading-[18px] text-white shadow-[0_0_0_2px_var(--surface)]">
            {unread >= 100 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && <Panel onClose={() => setOpen(false)} />}
    </div>
  );
}

function Panel({ onClose }: { onClose: () => void }) {
  const items = useQuery(api.notifications.list);
  const markRead = useMutation(api.notifications.markRead);
  const markAll = useMutation(api.notifications.markAllRead);
  const message = useMessage();
  const router = useRouter();
  const { t, locale } = useI18n();
  const now = useNow();
  const hasUnread = items?.some((n) => !n.read);

  return (
    <div
      role="dialog"
      aria-label={t("Bildirimler")}
      className="menu-pop fixed inset-x-3 top-16 z-50 flex max-h-[70vh] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_24px_60px_-28px_rgba(15,25,57,0.55)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-11 sm:w-[24rem]"
    >
      <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <p className="font-medium">{t("Bildirimler")}</p>
        {hasUnread && (
          <button type="button" onClick={() => void markAll()} className="link-draw whitespace-nowrap text-xs text-accent">
            {t("Tümünü okundu say")}
          </button>
        )}
      </div>
      <ul data-stagger className="flex-1 overflow-y-auto">
        {items === undefined ? (
          <li className="px-4 py-6 text-sm text-muted">{t("Yükleniyor…")}</li>
        ) : items.length === 0 ? (
          <li className="px-5 py-8 text-center text-sm leading-relaxed text-muted">
            {t("Henüz bildirim yok. Biri yazına dal açınca, yorum yapınca ya da seni takip edince burada görürsün.")}
          </li>
        ) : (
          items.map((n) => (
            <li key={n._id}>
              <button
                type="button"
                onClick={() => {
                  if (!n.read) void markRead({ notificationId: n._id });
                  onClose();
                  router.push(hrefOf(n));
                }}
                className={`flex w-full items-start gap-3 border-b border-border/60 px-4 py-3.5 text-left text-sm transition-colors last:border-b-0 hover:bg-accent-soft/40 ${n.read ? "" : "bg-accent-soft/25"}`}
              >
                <span className="relative mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-background font-display text-base text-caramel-strong">
                  {(n.actorName ?? "?").slice(0, 1).toLocaleUpperCase(locale === "en" ? "en" : "tr-TR")}
                  <span aria-hidden="true" className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-surface ${TONE[n.kind]}`} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="leading-snug">
                    <span className="font-medium">{n.actorName ? `@${n.actorName}` : t("Silinmiş hesap")}</span> {message(n)}{" "}
                    <ContentBadges adult={n.bookAdult} />
                  </span>
                  {now > 0 && <span className="mt-0.5 block text-xs text-muted">{timeAgo(n.createdAt, now, locale)}</span>}
                </span>
                {!n.read && <span aria-label={t("yeni")} className="mt-2 h-2 w-2 shrink-0 rounded-full bg-accent" />}
              </button>
            </li>
          ))
        )}
      </ul>
      <Link href="/following" onClick={onClose} className="border-t border-border px-4 py-3 text-center text-sm text-muted transition-colors hover:bg-accent-soft/40 hover:text-foreground">
        {t("Takip ettiklerinin yeni bölümleri →")}
      </Link>
    </div>
  );
}
