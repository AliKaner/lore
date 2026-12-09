"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { buttonPrimary, buttonSecondary } from "@/lib/ui";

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

// Blurs a +18 writing's cover and description in a list until the reader has
// confirmed their age (the confirmation is asked on the writing's page). The
// blurred copy is hidden from assistive technology and cannot be focused.
export function AdultBlur({ adult, children }: { adult?: boolean; children: ReactNode }) {
  const confirmed = useAdultConfirmed();
  if (!adult || confirmed) return <>{children}</>;
  return (
    <div aria-hidden="true" inert className="pointer-events-none shrink-0 select-none blur-md">
      {children}
    </div>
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
    try {
      window.localStorage.setItem(KEY, "1");
    } catch {
      // Blocked storage: the answer lasts until the page is closed.
    }
    listeners.forEach((listener) => listener());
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
