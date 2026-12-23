"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import { Search } from "lucide-react";
import { api } from "@/convex/_generated/api";
import EmptyState from "@/components/EmptyState";
import { GROUP_TITLE, HitMark, HitText } from "@/components/SearchRow";
import { useI18n } from "@/lib/i18n";
import { useDebounce } from "@/lib/useDebounce";
import { GROUP_ORDER, toHits } from "@/lib/searchHits";
import { pageStandard, pageY, pageTitle } from "@/lib/ui";

const MIN = 2;
const PER_GROUP = 20;

function SearchResults() {
  const { t } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const fromUrl = params.get("q") ?? "";
  const [text, setText] = useState(fromUrl);
  // The address this page set itself while you typed; any other (the header
  // box sent you here again) replaces what's typed.
  const written = useRef(fromUrl.trim());
  useEffect(() => {
    if (fromUrl.trim() !== written.current) {
      written.current = fromUrl.trim();
      setText(fromUrl);
    }
  }, [fromUrl]);

  const query = text.trim();
  const settled = useDebounce(query, 300);
  const results = useQuery(api.search.all, settled.length >= MIN ? { text: settled, limit: PER_GROUP } : "skip");
  const texts = useQuery(api.search.texts, settled.length >= MIN ? { text: settled, limit: PER_GROUP } : "skip");

  // Keep the address in step with what was searched, so the page can be shared and reloaded.
  useEffect(() => {
    if (settled === written.current) return;
    written.current = settled;
    router.replace(settled ? `/search?q=${encodeURIComponent(settled)}` : "/search");
  }, [settled, router]);

  const hits = results && texts ? toHits(results, texts) : [];
  const searching = query.length >= MIN && (settled !== query || results === undefined || texts === undefined);

  return (
    <main className={`${pageStandard} ${pageY}`}>
      <h1 className={`${pageTitle}`}>{t("Ara")}</h1>
      <form
        className="relative mt-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (query && query !== written.current) {
            written.current = query;
            router.replace(`/search?q=${encodeURIComponent(query)}`);
          }
        }}
      >
        <Search aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t("Yazar, yazı, dünya ya da metin ara…")}
          aria-label={t("Ara")}
          autoFocus
          autoComplete="off"
          className="h-10 w-full rounded-lg border border-border bg-surface pl-10 pr-3.5 text-sm outline-none transition-colors hover:border-border-hover focus:border-accent"
        />
      </form>

      {query.length === 0 ? (
        <EmptyState art="blank" compact title={t("Ne arıyorsun?")}>
          {t("Bir yazar adı, yazı başlığı, evrendeki bir karakter ya da metnin içinden bir cümle yaz.")}
        </EmptyState>
      ) : query.length < MIN ? (
        <p className="mt-8 text-sm text-muted">{t("Aramak için en az 2 harf yaz.")}</p>
      ) : searching && hits.length === 0 ? (
        <p className="mt-8 text-sm text-muted">{t("Aranıyor…")}</p>
      ) : hits.length === 0 ? (
        <EmptyState art="lost" compact title={t("Sonuç bulunamadı.")}>
          {t("Başka bir yazımla ya da daha kısa bir sözcükle dene.")}
        </EmptyState>
      ) : (
        <div className={`mt-8 space-y-8 transition-opacity ${searching ? "opacity-60" : ""}`}>
          {GROUP_ORDER.map((group) => {
            const rows = hits.filter((hit) => hit.group === group);
            if (rows.length === 0) return null;
            return (
              <section key={group}>
                <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.1em] text-muted">
                  {t(GROUP_TITLE[group])} <span className="font-normal">· {rows.length}</span>
                </h2>
                <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface">
                  {rows.map((hit) => (
                    <li key={hit.id}>
                      <Link href={hit.href} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-accent-soft/40">
                        <HitMark hit={hit} />
                        <HitText hit={hit} />
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={null}>
      <SearchResults />
    </Suspense>
  );
}
