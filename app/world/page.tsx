"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { ENTITY_KINDS, ENTITY_KIND_ORDER, kindFromSlug, type EntityKind } from "@/convex/entityKinds";
import { KindGlyph, errorText, eyebrow } from "@/components/entity/shared";
import EmptyState from "@/components/EmptyState";
import Loading from "@/components/Loading";
import SignInPrompt from "@/components/SignInPrompt";
import { useToast } from "@/components/Toaster";
import { buttonPrimary } from "@/lib/ui";
import { parseHeightMeters } from "@/lib/entityHeight";
import { useT } from "@/lib/i18n";
import { useEntityKinds } from "@/lib/localized";

const lower = (text: string) => text.toLocaleLowerCase("tr-TR");

function NewEntity({ initialKind, onClose }: { initialKind: EntityKind; onClose: () => void }) {
  const createEntity = useMutation(api.entities.create);
  const router = useRouter();
  const showToast = useToast();
  const t = useT();
  const kinds = useEntityKinds();
  const [kind, setKind] = useState<EntityKind>(initialKind);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (name.trim().length === 0) return;
    setBusy(true);
    try {
      const id = await createEntity({ kind, name });
      router.push(`/world/${id}`);
    } catch (err) {
      showToast(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="menu-pop mt-6 rounded-2xl border border-border bg-surface p-5 shadow-[0_24px_60px_-40px_rgba(15,25,57,0.55)]">
      <p className={`${eyebrow} text-caramel`}>{t("Ne ekliyorsun?")}</p>
      <div role="radiogroup" aria-label={t("Türü")} className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {ENTITY_KIND_ORDER.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={kind === option}
            onClick={() => setKind(option)}
            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors ${
              kind === option
                ? "border-accent bg-accent-soft/60 font-medium"
                : "border-border hover:border-border-hover hover:bg-background"
            }`}
          >
            <KindGlyph kind={option} />
            {kinds[option].label}
          </button>
        ))}
      </div>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <input
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={kinds[kind].namePlaceholder}
          aria-label={t("Adı")}
          className="h-11 flex-1 rounded-xl border border-border bg-background px-4 font-display text-xl outline-none focus:border-accent"
        />
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="h-11 rounded-xl px-4 text-sm text-muted hover:text-foreground">
            {t("Vazgeç")}
          </button>
          <button disabled={busy || name.trim().length === 0} className={`${buttonPrimary} h-11 rounded-xl`}>
            {busy ? t("Oluşturuluyor…") : t("Oluştur ve doldur")}
          </button>
        </div>
      </div>
    </form>
  );
}

function Universe() {
  const params = useSearchParams();
  const router = useRouter();
  const kind = kindFromSlug(params.get("kind") ?? params.get("tur"));
  const me = useQuery(api.users.me);
  const all = useQuery(api.entities.listMine, me ? {} : "skip");
  const t = useT();
  const kinds = useEntityKinds();
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(params.get("new") !== null || params.get("yeni") !== null);
  const [gender, setGender] = useState("");
  const [hair, setHair] = useState("");
  const [minHeight, setMinHeight] = useState("");

  const counts = useMemo(() => {
    const map = new Map<EntityKind, number>();
    for (const entity of all ?? []) map.set(entity.kind, (map.get(entity.kind) ?? 0) + 1);
    return map;
  }, [all]);

  if (me === null) return <SignInPrompt title={t("Kayıtlarını görmek için giriş yap")} />;

  const minHeightM = minHeight.trim() === "" ? null : Number.parseFloat(minHeight.replace(",", "."));
  const shown = (all ?? []).filter((entity) => {
    if (kind !== null && entity.kind !== kind) return false;
    if (query !== "" && !lower(entity.name).includes(lower(query))) return false;
    if (kind === "character") {
      if (gender !== "" && lower(entity.fields.gender ?? "").trim() !== lower(gender)) return false;
      if (hair !== "" && !lower(entity.fields.hair ?? "").includes(lower(hair))) return false;
      if (minHeightM !== null && Number.isFinite(minHeightM)) {
        const height = parseHeightMeters(entity.fields.height);
        if (height === null || height < minHeightM) return false;
      }
    }
    return true;
  });

  function pick(next: EntityKind | null) {
    router.replace(next ? `/world?kind=${ENTITY_KINDS[next].slug}` : "/world", { scroll: false });
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className={`${eyebrow} text-caramel`}>{t("Kayıtların")}</p>
          <h1 className="mt-2 font-display text-5xl tracking-tight">{t("Karakterler, yerler ve fazlası")}</h1>
          <p className="mt-3 max-w-xl text-muted">
            {t("Tek bir dünyaya bağlı olmak zorunda değilsin: kayıtlarını doğrudan kitaplara ya da birden fazla kitabı kapsayan dünyalara bağla.")}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/worlds"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm transition-colors hover:border-accent hover:text-accent"
          >
            {t("Dünyalar")}
          </Link>
          <Link
            href="/world/timeline"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm transition-colors hover:border-accent hover:text-accent"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M3 10h14M6 7v6M10 5v10M14 8v4" />
            </svg>
            {t("Zaman çizelgesi")}
          </Link>
          <Link
            href="/world/relations"
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm transition-colors hover:border-accent hover:text-accent"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <circle cx="5" cy="6" r="2" />
              <circle cx="15" cy="5" r="2" />
              <circle cx="10" cy="15" r="2" />
              <path d="M7 6.5l6-1M6 8l3 5.3M14 7l-3 6" />
            </svg>
            {t("İlişki ağı")}
          </Link>
          {!creating && (
            <button type="button" onClick={() => setCreating(true)} className={`${buttonPrimary} h-11 shrink-0 rounded-xl px-5`}>
              {t("+ Yeni ekle")}
            </button>
          )}
        </div>
      </div>

      {creating && <NewEntity initialKind={kind ?? "character"} onClose={() => setCreating(false)} />}

      <div className="mt-10 flex flex-col gap-4 border-b border-border pb-4 md:flex-row md:items-center md:justify-between">
        <nav aria-label={t("Türler")} className="-mx-1 flex gap-1 overflow-x-auto pb-1 [scrollbar-width:none]">
          {[null, ...ENTITY_KIND_ORDER].map((option) => {
            const count = option === null ? (all?.length ?? 0) : (counts.get(option) ?? 0);
            const active = option === kind;
            return (
              <button
                key={option ?? "all"}
                type="button"
                aria-current={active ? "page" : undefined}
                onClick={() => pick(option)}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm transition-colors ${
                  active ? "bg-ink text-on-ink" : "text-muted hover:bg-accent-soft/60 hover:text-foreground"
                }`}
              >
                {option === null ? t("Tümü") : kinds[option].plural}
                {count > 0 && <span className={`text-xs tabular-nums ${active ? "text-on-ink/60" : "text-muted/70"}`}>{count}</span>}
              </button>
            );
          })}
        </nav>
        {(all?.length ?? 0) > 0 && (
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Ada göre ara")}
            aria-label={t("Ada göre ara")}
            className="h-9 w-full rounded-full border border-border bg-surface px-4 text-sm outline-none focus:border-accent md:w-60"
          />
        )}
      </div>

      {kind === "character" && (all?.length ?? 0) > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select
            value={gender}
            onChange={(event) => setGender(event.target.value)}
            aria-label={t("Cinsiyete göre")}
            className="h-9 rounded-full border border-border bg-surface px-3 text-sm outline-none focus:border-accent"
          >
            <option value="">{t("Her cinsiyet")}</option>
            <option value="Kadın">{t("Kadın")}</option>
            <option value="Erkek">{t("Erkek")}</option>
          </select>
          <input
            value={hair}
            onChange={(event) => setHair(event.target.value)}
            placeholder={t("Saçına göre (ör. siyah)")}
            aria-label={t("Saçına göre (ör. siyah)")}
            className="h-9 w-40 rounded-full border border-border bg-surface px-3 text-sm outline-none focus:border-accent"
          />
          <input
            type="number"
            step="0.01"
            min="0"
            value={minHeight}
            onChange={(event) => setMinHeight(event.target.value)}
            placeholder={t("En az boy (m)")}
            aria-label={t("En az boy (m)")}
            className="h-9 w-32 rounded-full border border-border bg-surface px-3 text-sm outline-none focus:border-accent"
          />
          {(gender || hair || minHeight) && (
            <button
              type="button"
              onClick={() => {
                setGender("");
                setHair("");
                setMinHeight("");
              }}
              className="text-sm text-muted underline decoration-dotted underline-offset-4 hover:text-foreground"
            >
              {t("Filtreleri temizle")}
            </button>
          )}
        </div>
      )}

      {all === undefined ? (
        <Loading />
      ) : shown.length === 0 ? (
        <div className="mt-10">
          <EmptyState compact art="cast" title={kind ? t("Henüz kayıt yok: {kinds}", { kinds: kinds[kind].plural }) : query ? t("Bu adla bir şey yok") : t("Evrenin henüz boş")}>
            <p>
              {t("“Yeni ekle”ye bas ya da yazarken bir adı seç, sağ tıkla ve kaydet. Bir yazıya eklediğin her ad metinde vurgulanır.")}
            </p>
          </EmptyState>
        </div>
      ) : (
        <ul className="mt-8 grid grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((entity) => (
            <li key={entity._id}>
              <Link href={`/world/${entity._id}`} className="group block">
                <div className="relative overflow-hidden rounded-2xl border border-border bg-surface transition-[border-color,box-shadow,translate] duration-300 group-hover:-translate-y-0.5 group-hover:border-border-hover group-hover:shadow-[0_22px_40px_-30px_rgba(15,25,57,0.6)]">
                  {entity.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={entity.coverUrl} alt="" className="aspect-[4/5] w-full object-cover" loading="lazy" decoding="async" />
                  ) : (
                    <div className="flex aspect-[4/5] w-full items-center justify-center bg-[radial-gradient(circle_at_50%_40%,var(--accent-soft),transparent_70%)]">
                      <KindGlyph kind={entity.kind} size="lg" />
                    </div>
                  )}
                </div>
                <p className={`${eyebrow} mt-3 text-muted`}>{kinds[entity.kind].label}</p>
                <h2 className="mt-1 font-display text-2xl leading-tight group-hover:text-accent">{entity.name}</h2>
                {entity.summary && <p className="mt-1 line-clamp-2 text-sm leading-snug text-muted">{entity.summary}</p>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

export default function UniversePage() {
  return (
    <Suspense fallback={<Loading />}>
      <Universe />
    </Suspense>
  );
}
