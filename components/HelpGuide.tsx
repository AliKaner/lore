"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useConvexAuth } from "convex/react";
import { ArrowRight, ChevronDown, ChevronRight, CircleHelp } from "lucide-react";
import { useHelpGuide } from "@/lib/localized";
import { useT } from "@/lib/i18n";
import { iconButton, pillActive, pillInactive } from "@/lib/ui";
import { OwlFrame, type FrameName } from "@/components/Owl";

// Pages the guide can take you to straight away.
const QUICK_LINKS: { href: string; label: string }[] = [
  { href: "/my-writing", label: "Yazılarım" },
  { href: "/new", label: "Yeni yazı" },
  { href: "/world", label: "Evren" },
  { href: "/books", label: "Kitaplar" },
  { href: "/rooms", label: "Odalar" },
  { href: "/my-quotes", label: "Alıntılar" },
  { href: "/account", label: "Hesap" },
];

// Whether a help link points at the page the reader is on already (the path
// only: a query or a hash does not make it another page).
export function isHere(href: string, pathname: string) {
  const path = (value: string) => value.split(/[?#]/u)[0].replace(/\/+$/u, "") || "/";
  return path(href) === path(pathname);
}

const OWL_W = 84;
const OWL_H = Math.round((OWL_W * 222) / 212);

// The site's own help guide, in the bottom-right corner: the owl perches on
// the panel and helps — it waves when the panel opens, explains a topic you
// open, and points when you hover a link to a page. Headings for each area
// of the product, and under each, what it does and how.
function HelpPanel({ onClose }: { onClose: () => void }) {
  const t = useT();
  const categories = useHelpGuide();
  const router = useRouter();
  const pathname = usePathname();
  const { isAuthenticated } = useConvexAuth();
  const [openCategory, setOpenCategory] = useState<string | null>(categories[0]?.id ?? null);
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [frame, setFrame] = useState<FrameName>("idle");
  const frameRef = useRef<FrameName>("idle");
  const timers = useRef<number[]>([]);

  const show = useCallback((next: FrameName) => {
    frameRef.current = next;
    setFrame(next);
  }, []);
  const clearAll = useCallback(() => {
    timers.current.forEach((id) => window.clearTimeout(id));
    timers.current = [];
  }, []);
  // A cancelable run of frames; ends on `rest`.
  const play = useCallback(
    (steps: [FrameName, number][], rest: FrameName = "idle") => {
      clearAll();
      let at = 0;
      for (const [name, ms] of steps) {
        const when = at;
        timers.current.push(window.setTimeout(() => show(name), when));
        at += ms;
      }
      timers.current.push(window.setTimeout(() => show(rest), at));
    },
    [clearAll, show],
  );

  // Hello: a wave, then a word.
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!reduced) {
      play([
        ["wave-a", 200],
        ["wave-b", 200],
        ["wave-a", 200],
        ["wave-b", 200],
        ["wave-a", 200],
        ["talk", 450],
      ]);
    }
    const blink = window.setInterval(() => {
      if (frameRef.current !== "idle") return;
      show("blink");
      window.setTimeout(() => frameRef.current === "blink" && show("idle"), 130);
    }, 3800);
    return () => {
      window.clearInterval(blink);
      clearAll();
    };
  }, [play, show, clearAll]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  function go(href: string) {
    play(
      [
        ["happy", 450],
        ["wave-a", 200],
      ],
      "idle",
    );
    if (href !== pathname) router.push(href);
  }

  return (
    <div className="fixed bottom-4 right-4 z-[70] w-[min(25rem,calc(100vw-2rem))]">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-6"
        style={{ width: OWL_W, height: OWL_H, top: -Math.round(OWL_H * 0.846) + 1 }}
      >
        <OwlFrame frame={frame} className="size-full" />
      </div>
      <div
        role="dialog"
        aria-labelledby="help-guide-title"
        className="menu-pop relative flex max-h-[min(34rem,calc(100vh-12rem))] flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 id="help-guide-title" className="font-display text-xl">
              {t("Yardım")}
            </h2>
            <p className="mt-0.5 text-sm text-muted">{t("Merhaba! Neye bakalım?")}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Kapat")}
            className={`${iconButton} !h-8 !w-8`}
          >
            ✕
          </button>
        </div>
        <div className="overflow-y-auto px-2 py-2 sm:px-3">
          {isAuthenticated && (
            <div className="border-b border-border/60 px-2 pb-3 pt-1">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
                {t("Hızlı geçiş")}
              </p>
              <div className="flex flex-wrap gap-x-1.5 gap-y-2">
                {QUICK_LINKS.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    onClick={() => go(link.href)}
                    onMouseEnter={() => play([["point", 700]])}
                    onFocus={() => play([["point", 700]])}
                    aria-current={pathname === link.href ? "page" : undefined}
                    className={`${pathname === link.href ? pillActive : pillInactive} !h-8 !px-3 !text-xs`}
                  >
                    {t(link.label)}
                  </Link>
                ))}
              </div>
            </div>
          )}
          {categories.map((category) => {
            const categoryOpen = openCategory === category.id;
            return (
              <div key={category.id} className="border-b border-border/60 py-1 last:border-none">
                <button
                  type="button"
                  onClick={() => {
                    setOpenCategory(categoryOpen ? null : category.id);
                    play([["talk", 450]]);
                  }}
                  aria-expanded={categoryOpen}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors hover:bg-accent-soft/50"
                >
                  {category.title}
                  {categoryOpen ? (
                    <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
                  ) : (
                    <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
                  )}
                </button>
                {categoryOpen && (
                  <div className="flex flex-col gap-0.5 px-1 pb-2">
                    {category.items.map((item) => {
                      const itemOpen = openItem === item.id;
                      return (
                        <div key={item.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setOpenItem(itemOpen ? null : item.id);
                              if (itemOpen) play([["idle", 100]]);
                              else play([["explain", 1400], ["talk", 400]]);
                            }}
                            aria-expanded={itemOpen}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-accent-soft/40"
                          >
                            {item.title}
                            {itemOpen ? (
                              <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted" />
                            ) : (
                              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted" />
                            )}
                          </button>
                          {itemOpen && (
                            <div className="px-3 pb-2.5 pt-0.5">
                              <p className="text-sm leading-relaxed text-muted">{item.how}</p>
                              {item.href && isAuthenticated && !isHere(item.href, pathname) && (
                                <Link
                                  href={item.href}
                                  onClick={() => go(item.href!)}
                                  onMouseEnter={() => play([["point", 700]])}
                                  className="mt-2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-accent-contrast transition-colors hover:bg-accent-hover"
                                >
                                  {t("Şuraya git")}
                                  <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                                </Link>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function HelpGuide() {
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        title={t("Yardım")}
        aria-label={t("Yardım")}
        aria-expanded={open}
        className={iconButton}
      >
        <CircleHelp aria-hidden="true" className="h-5 w-5" />
      </button>
      {/* On the page itself, so a folded "⋯" tools menu on a phone can't hide it. */}
      {open && createPortal(<HelpPanel onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}
