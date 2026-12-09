"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useQuery } from "convex/react";
import { Search } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { GROUP_TITLE, HitMark, HitText } from "@/components/SearchRow";
import { useT } from "@/lib/i18n";
import { usePopupPosition } from "@/lib/popupPosition";
import { useDebounce } from "@/lib/useDebounce";
import { pickTop, toHits } from "@/lib/searchHits";

// How many results the dropdown lists before "see all".
const ROOM = 5;
const MIN = 2;

// The search pill in the header: one box for writers, writings, worlds, world
// entries and the words inside texts. Results show as you type (a moment
// after you stop); Enter opens the full results page, or the highlighted
// result if you moved to one.
// Ctrl/⌘+K jumps into it.
export default function SearchBox() {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(-1);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const position = usePopupPosition(boxRef, open, 420);

  const query = text.trim();
  const settled = useDebounce(query, 300);
  const searching = open && settled.length >= MIN;
  const results = useQuery(api.search.all, searching ? { text: settled, limit: ROOM } : "skip");
  const texts = useQuery(api.search.texts, searching ? { text: settled, limit: ROOM } : "skip");
  const hits = results && texts ? pickTop(toHits(results, texts), ROOM) : [];
  const waiting = query.length >= MIN && (settled !== query || results === undefined || texts === undefined);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setExpanded(true);
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  const close = () => {
    setOpen(false);
    setText("");
    setActive(-1);
    setExpanded(false);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      if (hits.length === 0) return;
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      // -1 is "nothing picked": the field itself, where Enter means "all results".
      const slots = hits.length + 1;
      setActive((current) => ((current + 1 + step + slots) % slots) - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (active >= 0 && hits[active]) {
        router.push(hits[active].href);
        close();
      } else if (query) {
        router.push(`/search?q=${encodeURIComponent(query)}`);
        close();
      }
    }
  };

  // Idle, the search is just an icon; clicking it opens the field.
  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        aria-label={t("Ara")}
        title={`${t("Ara")} (Ctrl/⌘+K)`}
        className="inline-flex h-9 w-9 shrink-0 max-sm:w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground"
      >
        <Search aria-hidden="true" className="h-[1.125rem] w-[1.125rem]" />
      </button>
    );
  }

  return (
    <div ref={boxRef} className="relative max-sm:w-full">
      <div className="relative">
        <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
        <input
          ref={inputRef}
          type="search"
          autoFocus
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setActive(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            if (!text.trim()) setExpanded(false);
          }}
          onKeyDown={onKeyDown}
          placeholder={t("Ara…")}
          aria-label={t("Ara")}
          autoComplete="off"
          className="h-8 w-44 max-sm:w-full rounded-full border border-border bg-surface pl-8 pr-3 text-sm outline-none transition-[width,border-color] duration-200 placeholder:text-muted hover:border-border-hover focus:border-accent sm:w-52 sm:focus:w-60 [&::-webkit-search-cancel-button]:hidden"
        />
      </div>
      {open && query.length >= MIN && (
        <div
          role="dialog"
          aria-label={t("Ara")}
          className="menu-pop fixed z-[60] overflow-y-auto rounded-2xl border border-border bg-surface p-2 shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]"
          style={{ ...position, transformOrigin: "100% 0" }}
        >
          {query.length >= MIN && (
            <div aria-live="polite">
              {hits.length > 0 ? (
                <ul role="listbox">
                  {hits.map((hit, index) => {
                    const heading = index === 0 || hits[index - 1].group !== hit.group;
                    return (
                      <li key={`${hit.group}-${hit.id}`} role="presentation">
                        {heading && (
                          <p className="px-2 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                            {t(GROUP_TITLE[hit.group])}
                          </p>
                        )}
                        <Link
                          href={hit.href}
                          role="option"
                          aria-selected={index === active}
                          onClick={close}
                          onMouseEnter={() => setActive(index)}
                          className={`flex items-center gap-3 rounded-lg px-2 py-1.5 transition-colors ${index === active ? "bg-accent-soft/70" : "hover:bg-accent-soft/50"}`}
                        >
                          <HitMark hit={hit} />
                          <HitText hit={hit} />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="px-2 py-3 text-sm text-muted">{waiting ? t("Aranıyor…") : t("Sonuç bulunamadı.")}</p>
              )}
              <Link
                href={`/search?q=${encodeURIComponent(query)}`}
                onClick={close}
                className="mt-1 flex h-9 items-center justify-between rounded-lg px-2 text-xs text-muted transition-colors hover:bg-accent-soft/50 hover:text-foreground"
              >
                <span>{t("Tüm sonuçları gör")}</span>
                <kbd className="rounded border border-border px-1.5 py-0.5 font-sans text-[11px]">Enter</kbd>
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
