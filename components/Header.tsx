"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Plus } from "lucide-react";
import { usePathname } from "next/navigation";
import { useOwlLeave } from "@/components/OwlTransition";
import { PlusSeal } from "@/components/PlusBadge";
import { useQuery } from "convex/react";
import { Authenticated, AuthLoading, Unauthenticated, useConvexAuth } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "@/convex/_generated/api";
import { levelInfo } from "@/lib/levels";
import { buttonPrimary, buttonSecondary, buttonSmall, pageWide } from "@/lib/ui";
import { useCommunityOpen } from "@/lib/community";
import Wordmark from "@/components/Wordmark";
import StoredImage from "@/components/StoredImage";
import NotificationBell from "@/components/NotificationBell";
import WritingRoom from "@/components/WritingRoom";
import HelpGuide from "@/components/HelpGuide";
import OwlAvatar from "@/components/OwlAvatar";
import { ModeButton, ThemeButton } from "@/components/ThemePicker";
import SearchBox from "@/components/SearchBox";
import { LanguageSwitch, useT } from "@/lib/i18n";
import { signOutAndPurge } from "@/lib/offlineCopies";

export const WRITING_SCREEN = /^\/book\/[^/]+((\/chapter\/[^/]+)?\/(write|edit)|\/print)$/;

const navLink =
  "inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-lg px-2.5 text-sm text-muted transition-[background-color,color,transform] duration-150 hover:bg-accent-soft/50 hover:text-foreground active:scale-[0.97]";
const navLinkActive = "bg-accent-soft/60 !text-foreground";

function NavLinks() {
  const nav = useRef<HTMLElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });
  const communityOpen = useCommunityOpen();
  const pathname = usePathname();
  const t = useT();
  const links = [
    { href: "/my-writing", label: t("Yazılarım") },
    { href: "/world", label: t("Evren") },
    { href: "/books", label: t("Kitaplar") },
    { href: "/rooms", label: t("Odalar") },
    ...(communityOpen
      ? [
          { href: "/discover", label: t("Keşfet") },
          { href: "/library", label: t("Kütüphanem") },
          { href: "/moderation", label: t("Moderasyon") },
        ]
      : []),
  ];
  const count = links.length;
  useEffect(() => {
    const el = nav.current;
    if (!el) return;
    const measure = () =>
      setEdges({ start: el.scrollLeft > 4, end: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    measure();
    el.addEventListener("scroll", measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => {
      el.removeEventListener("scroll", measure);
      observer.disconnect();
    };
  }, [count]);
  // The nav never breaks onto a second line: when there are more tabs than
  // room, it scrolls sideways, and a soft fade on the cut edge says so.
  const fade = `linear-gradient(to right, transparent 0, #000 ${edges.start ? "1.5rem" : "0px"}, #000 calc(100% - ${edges.end ? "1.5rem" : "0px"}), transparent 100%)`;
  return (
    <nav
      ref={nav}
      className="flex min-w-0 items-center gap-0.5 overflow-x-auto [scrollbar-width:none]"
      style={{ maskImage: fade, WebkitMaskImage: fade }}
    >
      {links.map((link) => {
        const current = pathname === link.href || pathname.startsWith(`${link.href}/`);
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={current ? "page" : undefined}
            className={`${navLink} ${current ? navLinkActive : ""}`}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

// One place for everything about you: your picture and name open a menu with
// your profile (and level), your account and signing out.
function UserBadge() {
  const me = useQuery(api.users.me);
  const plus = useQuery(api.plus.mine, {});
  const unread = useQuery(api.support.unreadCount, {}) ?? 0;
  const communityOpen = useCommunityOpen();
  const { signOut } = useAuthActions();
  const leave = useOwlLeave();
  const t = useT();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (!me) return null;
  const { badge, title } = levelInfo(me.level, me.xp);
  const name = me.username ?? t("Profilim");
  const item =
    "flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm text-foreground transition-colors hover:bg-accent-soft/60";
  return (
    <div className="flex items-center gap-1 text-sm">
      <NotificationBell />
      <div ref={root} className="relative">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={name}
          title={name}
          className="inline-flex h-10 items-center gap-2 rounded-lg py-1 pl-1 pr-2.5 font-medium transition-[background-color,transform] hover:bg-accent-soft/60 active:scale-[0.97]"
        >
          <span className="relative inline-flex h-7 w-7 shrink-0 overflow-hidden rounded-full">
            <StoredImage
              storageId={me.avatarStorageId}
              alt=""
              className="h-full w-full"
              fallback={<OwlAvatar seed={me._id} />}
            />
          </span>
          {unread ? <span aria-hidden="true" className="h-2 w-2 rounded-full bg-caramel" /> : null}
          <ChevronDown aria-hidden="true" className={`h-3.5 w-3.5 text-muted transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
        {open && (
          <div
            role="menu"
            data-stagger
            className="menu-pop absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl border border-border bg-surface p-1.5 shadow-[0_24px_60px_-28px_rgba(15,25,57,0.55)]"
          >
            {communityOpen && (
              <p
                title={t(title)}
                className="px-3 pb-2 pt-1.5 text-xs text-muted"
              >
                {badge} {t("Seviye {n}", { n: me.level })} · {t(title)}
              </p>
            )}
            <Link role="menuitem" href={`/profile/${me._id}`} onClick={() => setOpen(false)} className={item}>
              {t("Profilim")}
            </Link>
            <Link role="menuitem" href="/badges" onClick={() => setOpen(false)} className={item}>
              {t("Rozetlerin")}
            </Link>
            <Link role="menuitem" href="/account" onClick={() => setOpen(false)} className={item}>
              {t("Hesap")}
            </Link>
            <Link role="menuitem" href="/membership" onClick={() => setOpen(false)} className={item}>
              <PlusSeal className="h-4 w-4" />
              {plus?.isPlus ? t("Plus üyeliği") : t("Plus'ı keşfet")}
            </Link>
            <Link role="menuitem" href="/my-quotes" onClick={() => setOpen(false)} className={item}>
              {t("Alıntılar")}
            </Link>
            <Link role="menuitem" href="/following" onClick={() => setOpen(false)} className={item}>
              {t("Takip")}
            </Link>
            <Link role="menuitem" href="/groups" onClick={() => setOpen(false)} className={item}>
              {t("Gruplarım")}
            </Link>
            <Link role="menuitem" href="/wishlist" onClick={() => setOpen(false)} className={item}>
              {t("İstekler")}
            </Link>
            <Link role="menuitem" href="/support" onClick={() => setOpen(false)} className={item}>
              {t("Destek")}
              {unread ? (
                <span className="ml-auto min-w-5 rounded-full bg-caramel px-1.5 text-center text-[11px] font-semibold text-ink">{unread}</span>
              ) : null}
            </Link>
            {plus?.isAdmin && (
              <Link role="menuitem" href="/admin/support" onClick={() => setOpen(false)} className={item}>
                {t("Gelen kutusu (yönetici)")}
              </Link>
            )}
            {plus?.isAdmin && (
              <Link role="menuitem" href="/admin/reports" onClick={() => setOpen(false)} className={item}>
                {t("Şikayetler (yönetici)")}
              </Link>
            )}
            <div className="my-1.5 h-px bg-border" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                void leave(() => signOutAndPurge(signOut), "/");
              }}
              className={item}
            >
              {t("Çıkış")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Header() {
  const pathname = usePathname();
  const { isAuthenticated } = useConvexAuth();
  const t = useT();
  // The landing and sign-in pages carry their own wordmark, and the writing
  // screen has its own slim bar so nothing else competes with the text.
  if (pathname === "/" || pathname === "/sign-in" || WRITING_SCREEN.test(pathname)) return null;
  // One row on a wide screen: wordmark, tabs (which scroll if crowded), tools,
  // then you. On a phone it settles into two even rows instead: wordmark and
  // you on top, tabs and tools below.
  return (
    <header className="border-b border-border">
      <div
        className={`${pageWide} grid items-center gap-x-4 gap-y-2.5 py-3 ${
          isAuthenticated
            ? "grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[auto_minmax(0,1fr)_auto_auto]"
            : "grid-cols-[minmax(0,1fr)_auto]"
        }`}
      >
        <div className="col-start-1 row-start-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-2 justify-self-start">
          <Link href={isAuthenticated ? "/my-writing" : "/"} className="shrink-0 text-2xl">
            <Wordmark />
          </Link>
          <SearchBox />
        </div>
        {/* The desk's pages are for signed-in writers only. */}
        <Authenticated>
          <div className="col-start-1 row-start-2 min-w-0 md:col-start-2 md:row-start-1">
            <NavLinks />
          </div>
        </Authenticated>
        <div
          className={`flex items-center justify-end gap-1 ${
            isAuthenticated ? "col-start-2 row-start-2 md:col-start-3 md:row-start-1" : "col-start-2 row-start-1"
          }`}
        >
          <Authenticated>
            <div>
              <WritingRoom />
            </div>
          </Authenticated>
          <LanguageSwitch />
          <ModeButton />
          <ThemeButton />
          <HelpGuide />
          <AuthLoading>
            <span className="px-2 text-muted">…</span>
          </AuthLoading>
          <Unauthenticated>
            {pathname !== "/sign-in" && (
              <Link href="/sign-in" className={`${buttonSecondary} ${buttonSmall} ml-1.5`}>
                {t("Giriş yap")}
              </Link>
            )}
          </Unauthenticated>
        </div>
        <Authenticated>
          <div className="col-start-2 row-start-1 flex items-center justify-end gap-1.5 md:col-start-4">
            <Link
              href="/new"
              aria-label={t("+ Yeni yazı")}
              title={t("+ Yeni yazı")}
              className={`${buttonPrimary} !h-10 !px-0 w-10`}
            >
              <Plus aria-hidden="true" className="h-4 w-4" />
            </Link>
            <UserBadge />
          </div>
        </Authenticated>
      </div>
    </header>
  );
}
