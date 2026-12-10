"use client";

import { createContext, useContext, useState, useSyncExternalStore, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { buttonPrimary, buttonSecondary, buttonSmall } from "@/lib/ui";

// The reader says once, on this device, that they are 18 or over.
const KEY = "booktion:18";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function read() {
  try {
    return window.localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
}

// Marks on a writing: +18 and, when explicit, smut.
export function ContentBadges({ adult, smut }: { adult?: boolean; smut?: boolean }) {
  if (!adult && !smut) return null;
  const chip =
    "inline-flex h-6 items-center rounded-full border border-red-300 px-2 text-[11px] font-semibold tracking-wide text-red-700 dark:border-red-900 dark:text-red-300";
  return (
    <>
      {adult && <span className={chip}>+18</span>}
      {smut && <span className={chip}>Smut</span>}
    </>
  );
}

// Whether this device's reader has said they are 18 or over. Before the page
// is on the client the answer is "not yet", so nothing +18 shows by default.
function useAdultConfirmed() {
  return useSyncExternalStore(subscribe, read, () => false);
}

// Remembers on this device that the reader is 18 or over.
function rememberAdult() {
  try {
    window.localStorage.setItem(KEY, "1");
  } catch {
    // Blocked storage: the answer lasts until the page is closed.
  }
  listeners.forEach((listener) => listener());
}

interface Reveal {
  hidden: boolean;
  asking: boolean;
  ask: () => void;
  confirm: () => void;
  cancel: () => void;
}

// One +18 item's reveal state. Revealing is per item and resets on reload;
// the age confirmation behind it is asked once per device.
function useReveal(adult: boolean, exempt: boolean): Reveal {
  const confirmed = useAdultConfirmed();
  const [revealed, setRevealed] = useState(false);
  const [asking, setAsking] = useState(false);
  return {
    hidden: adult && !exempt && !revealed,
    asking,
    ask: () => (confirmed ? setRevealed(true) : setAsking(true)),
    confirm: () => {
      rememberAdult();
      setAsking(false);
      setRevealed(true);
    },
    cancel: () => setAsking(false),
  };
}

const ItemContext = createContext<Reveal | null>(null);

// One +18 item in a list (a card, a row, a quote): everything blurred inside
// it is revealed together by one click. Its writer is never blurred.
export function AdultItem({ adult, exempt = false, children }: { adult?: boolean; exempt?: boolean; children: ReactNode }) {
  const reveal = useReveal(adult === true, exempt);
  return <ItemContext.Provider value={reveal}>{children}</ItemContext.Provider>;
}

// Blurs a +18 item's cover, description, snippet or quote in a list. The
// blurred copy is hidden from assistive technology and replaced by a labelled
// button: a click (or Enter / Space) reveals the item, asking the reader to
// confirm they are 18 or over first when they have not on this device. Inside
// an AdultItem the reveal is shared with the rest of that item.
export function AdultBlur({
  adult,
  exempt = false,
  className = "shrink-0",
  children,
}: {
  adult?: boolean;
  exempt?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const t = useT();
  const own = useReveal(adult === true, exempt);
  const item = useContext(ItemContext);
  const reveal = item ?? own;
  // Inside an item the question shows where it was asked, not on every part.
  const [asked, setAsked] = useState(false);
  if (!reveal.hidden) return <>{children}</>;

  // The blurred thing often sits inside a link: the click is this button's.
  const stop = (event: MouseEvent | KeyboardEvent) => {
    event.preventDefault();
    event.stopPropagation();
  };
  return (
    <span className={`relative block ${className}`}>
      <span aria-hidden="true" inert className="pointer-events-none block select-none blur-md">
        {children}
      </span>
      <span
        role="button"
        tabIndex={0}
        aria-label={t("+18 · içerik gizli")}
        onClick={(event) => {
          stop(event);
          setAsked(true);
          reveal.ask();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          stop(event);
          setAsked(true);
          reveal.ask();
        }}
        className="absolute inset-0 cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-accent"
      />
      {reveal.asking && asked && (
        <span
          role="group"
          aria-label={t("Yaş onayı")}
          onClick={stop}
          className="absolute left-0 top-full z-30 mt-1 flex w-56 flex-col gap-2 rounded-xl border border-border bg-surface p-3 text-left text-sm font-normal text-foreground shadow-lg"
        >
          <span>{t("Görmek için 18 yaşında ya da daha büyük olduğunu onayla.")}</span>
          <span className="flex gap-2">
            <button type="button" onClick={(event) => { stop(event); reveal.confirm(); }} className={`${buttonPrimary} ${buttonSmall}`}>
              {t("18 yaşındayım ya da daha büyüğüm")}
            </button>
            <button type="button" onClick={(event) => { stop(event); reveal.cancel(); }} className={`${buttonSecondary} ${buttonSmall}`}>
              {t("Vazgeç")}
            </button>
          </span>
        </span>
      )}
    </span>
  );
}

// Holds back a +18 writing until the reader confirms their age. The writer
// of the writing always sees it.
export default function AdultGate({
  adult,
  exempt = false,
  children,
}: {
  adult: boolean;
  exempt?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  const confirmed = useAdultConfirmed();
  const [, bump] = useState(0);
  if (!adult || exempt || confirmed) return <>{children}</>;

  function confirm() {
    rememberAdult();
    bump((n) => n + 1);
  }

  return (
    <main className="mx-auto max-w-md px-4 py-24 text-center">
      <p className="font-display text-5xl text-red-700 dark:text-red-300">+18</p>
      <h1 className="mt-4 font-display text-2xl">{t("Bu yazı yetişkinlere göre")}</h1>
      <p className="mt-3 text-sm text-muted">
        {t("Açık içerik barındırabilir. Devam etmek için 18 yaşında ya da daha büyük olduğunu onayla.")}
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={confirm} className={buttonPrimary}>
          {t("18 yaşındayım ya da daha büyüğüm")}
        </button>
        <Link href="/" className={buttonSecondary}>
          {t("Geri dön")}
        </Link>
      </div>
    </main>
  );
}
