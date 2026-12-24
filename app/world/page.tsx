"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Grid2x2, Grid3x3 } from "lucide-react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { ENTITY_KINDS, ENTITY_KIND_ORDER, kindFromSlug, type EntityKind } from "@/convex/entityKinds";
import { KindGlyph, errorText, eyebrow } from "@/components/entity/shared";
import EmptyState from "@/components/EmptyState";
import Loading from "@/components/Loading";
import SignInPrompt from "@/components/SignInPrompt";
import { useToast } from "@/components/Toaster";
import { buttonLink, buttonPrimary, buttonQuiet, buttonSecondary, buttonSmall, inputBase, pageWide, pageY } from "@/lib/ui";
import { parseHeightMeters } from "@/lib/entityHeight";
import { useT } from "@/lib/i18n";
import { useEntityKinds } from "@/lib/localized";
import Select from "@/components/Select";

const lower = (text: string) => text.toLocaleLowerCase("tr-TR");

type Sort = "recent" | "oldest" | "az" | "za";
const ORDER: Record<Sort, (a: { name: string; updatedAt: number }, b: { name: string; updatedAt: number }) => number> = {
  recent: (a, b) => b.updatedAt - a.updatedAt,
  oldest: (a, b) => a.updatedAt - b.updatedAt,
  az: (a, b) => a.name.localeCompare(b.name, "tr"),
  za: (a, b) => b.name.localeCompare(a.name, "tr"),
};

// Cards are small unless the writer asks for big ones; the choice stays on this device.
const SIZE_KEY = "booktion:evren-kart";
type Size = "small" | "large";
const readSize = (): Size => (typeof window !== "undefined" && window.localStorage.getItem(SIZE_KEY) === "large" ? "large" : "small");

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
      <div role="radiogroup" aria-label={t("Türü")} className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {ENTITY_KIND_ORDER.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={kind === option}
            onClick={() => setKind(option)}
            className={`flex items-center gap-2 rounded-lg border px-3.5 py-2.5 text-left text-sm transition-[background-color,border-color] duration-150 active:scale-[0.97] ${
              kind === option
                ? "border-accent bg-accent-soft/60 font-medium"
                : "border-border hover:border-border-hover hover:bg-accent-soft/40"
            }`}
          >
            <KindGlyph kind={option} />
            {kinds[option].label}
          </button>
        ))}
      </div>
      <div className="mt-5 flex flex-col gap-3 sm:flex-row">
        <input
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={kinds[kind].namePlaceholder}
          aria-label={t("Adı")}
          className={`${inputBase} !h-11 flex-1 !bg-background font-display !text-xl`}
        />
        <div className="flex shrink-0 gap-2">
          <button type="button" onClick={onClose} className={`${buttonQuiet} !h-11`}>
            {t("Vazgeç")}
          </button>
          <button disabled={busy || name.trim().length === 0} className={`${buttonPrimary} !h-11`}>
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
  const [sort, setSort] = useState<Sort>("recent");
  const [size, setSize] = useState<Size>(readSize);
  const small = size === "small";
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
  shown.sort(ORDER[sort]);

  function pick(next: EntityKind | null) {
    router.replace(next ? `/world?kind=${ENTITY_KINDS[next].slug}` : "/world", { scroll: false });
  }

  return (
    <main className={`${pageWide} ${pageY}`}>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className={`${eyebrow} text-caramel`}>{t("Kayıtların")}</p>
          <h1 className="mt-2 font-display text-5xl tracking-tight">{t("Karakterler, yerler ve fazlası")}</h1>
          <p className="mt-3 max-w-xl text-muted">
            {t("Tek bir dünyaya bağlı olmak zorunda değilsin: kayıtlarını doğrudan kitaplara ya da birden fazla kitabı kapsayan dünyalara bağla.")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2.5 lg:shrink-0 lg:flex-nowrap">
          <Link href="/worlds" className={`${buttonSecondary} ${buttonSmall}`}>
            {t("Dünyalar")}
          </Link>
          <Link href="/world/timeline" className={`${buttonSecondary} ${buttonSmall}`}>
            <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <path d="M3 10h14M6 7v6M10 5v10M14 8v4" />
            </svg>
            {t("Zaman çizelgesi")}
          </Link>
          <Link href="/world/relations" className={`${buttonSecondary} ${buttonSmall}`}>
            <svg viewBox="0 0 20 20" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
              <circle cx="5" cy="6" r="2" />
              <circle cx="15" cy="5" r="2" />
              <circle cx="10" cy="15" r="2" />
              <path d="M7 6.5l6-1M6 8l3 5.3M14 7l-3 6" />
            </svg>
            {t("İlişki ağı")}
          </Link>
          {!creating && (
            <button type="button" onClick={() => setCreating(true)} className={`${buttonPrimary} ${buttonSmall}`}>
              {t("+ Yeni ekle")}
            </button>
          )}
        </div>
      </div>

      {creating && <NewEntity initialKind={kind ?? "character"} onClose={() => setCreating(false)} />}

      <div className="mt-10 flex flex-wrap items-center gap-2.5 border-b border-border pb-4">
        <Select
          value={kind ?? ""}
          onChange={(event) => pick((event.target.value || null) as EntityKind | null)}
          aria-label={t("Türler")}
          className={`${inputBase} !h-10 !w-full !py-0 sm:!w-52`}
        >
          {[null, ...ENTITY_KIND_ORDER].map((option) => {
            const count = option === null ? (all?.length ?? 0) : (counts.get(option) ?? 0);
            return (
              <option key={option ?? "all"} value={option ?? ""}>
                {option === null ? t("Tümü") : kinds[option].plural}
                {count > 0 ? ` (${count})` : ""}
              </option>
            );
          })}
        </Select>
        {(all?.length ?? 0) > 0 && (
          <>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("Ada göre ara")}
              aria-label={t("Ada göre ara")}
              className={`${inputBase} !h-10 !w-full !py-0 sm:!w-auto sm:min-w-0 sm:flex-1`}
            />
            <Select value={sort} onChange={(event) => setSort(event.target.value as Sort)} aria-label={t("Sırala")} className={`${inputBase} !h-10 !w-full !py-0 sm:!w-48`}>
              <option value="recent">{t("Son düzenlenen")}</option>
              <option value="oldest">{t("En eski düzenlenen")}</option>
              <option value="az">{t("Ada göre (A–Z)")}</option>
              <option value="za">{t("Ada göre (Z–A)")}</option>
            </Select>
            <div role="radiogroup" aria-label={t("Kart boyutu")} className="flex h-10 shrink-0 items-center gap-0.5 rounded-lg border border-border bg-surface p-0.5">
              {([
                ["small", t("Küçük kartlar"), Grid3x3],
                ["large", t("Büyük kartlar"), Grid2x2],
              ] as const).map(([id, label, Icon]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={size === id}
                  aria-label={label}
                  title={label}
                  onClick={() => {
                    setSize(id);
                    window.localStorage.setItem(SIZE_KEY, id);
                  }}
                  className={`flex h-full w-9 items-center justify-center rounded-md transition-colors ${size === id ? "bg-accent-soft text-foreground" : "text-muted hover:text-foreground"}`}
                >
                  <Icon aria-hidden="true" className="h-4 w-4" />
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {kind === "character" && (all?.length ?? 0) > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-2.5">
          <Select
            value={gender}
            onChange={(event) => setGender(event.target.value)}
            aria-label={t("Cinsiyete göre")}
            className={`${inputBase} !h-10 !w-auto !py-0`}
          >
            <option value="">{t("Her cinsiyet")}</option>
            <option value="Kadın">{t("Kadın")}</option>
            <option value="Erkek">{t("Erkek")}</option>
          </Select>
          <input
            value={hair}
            onChange={(event) => setHair(event.target.value)}
            placeholder={t("Saçına göre (ör. siyah)")}
            aria-label={t("Saçına göre (ör. siyah)")}
            className={`${inputBase} !h-10 !w-40 !py-0`}
          />
          <input
            type="number"
            step="0.01"
            min="0"
            value={minHeight}
            onChange={(event) => setMinHeight(event.target.value)}
            placeholder={t("En az boy (m)")}
            aria-label={t("En az boy (m)")}
            className={`${inputBase} !h-10 !w-32 !py-0`}
          />
          {(gender || hair || minHeight) && (
            <button
              type="button"
              onClick={() => {
                setGender("");
                setHair("");
                setMinHeight("");
              }}
              className={`${buttonLink} whitespace-nowrap`}
            >
              {t("Filtreleri temizle")}
            </button>
          )}
        </div>
      )}

      {all === undefined ? (
        <Loading />
      ) : shown.length === 0 ? (
        <div className="mt-12">
          <EmptyState compact art="cast" title={kind ? t("Henüz kayıt yok: {kinds}", { kinds: kinds[kind].plural }) : query ? t("Bu adla bir şey yok") : t("Evrenin henüz boş")}>
            <p>
              {t("“Yeni ekle”ye bas ya da yazarken bir adı seç, sağ tıkla ve kaydet. Bir yazıya eklediğin her ad metinde vurgulanır.")}
            </p>
          </EmptyState>
        </div>
      ) : (
        <ul data-stagger className={`mt-8 grid ${small ? "grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-7" : "grid-cols-2 gap-x-5 gap-y-8 sm:grid-cols-3 lg:grid-cols-4"}`}>
          {shown.map((entity) => (
            <li key={entity._id}>
              <Link href={`/world/${entity._id}`} className="group block">
                <div className={`relative overflow-hidden ${small ? "rounded-xl" : "rounded-2xl"} border border-border bg-surface lift group-hover:border-border-hover`}>
                  {entity.coverUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={entity.coverUrl} alt="" className="aspect-[4/5] w-full object-cover" loading="lazy" decoding="async" />
                  ) : (
                    <div className="flex aspect-[4/5] w-full items-center justify-center bg-[radial-gradient(circle_at_50%_40%,var(--accent-soft),transparent_70%)]">
                      <KindGlyph kind={entity.kind} size="lg" />
                    </div>
                  )}
                </div>
                <p className={`${eyebrow} ${small ? "mt-2" : "mt-3"} text-muted`}>{kinds[entity.kind].label}</p>
                <h2 className={`font-display leading-tight group-hover:text-accent ${small ? "mt-0.5 text-base" : "mt-1 text-2xl"}`}>{entity.name}</h2>
                {entity.summary && <p className={`leading-snug text-muted ${small ? "line-clamp-1 text-xs" : "mt-1 line-clamp-2 text-sm"}`}>{entity.summary}</p>}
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
