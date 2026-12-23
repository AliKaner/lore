"use client";

import SegmentTrack from "@/components/SegmentTrack";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAction, useConvexAuth, useQuery } from "convex/react";
import { Check, Headphones, MessageCircle, Palette } from "lucide-react";
import { useEffect } from "react";
import { api } from "@/convex/_generated/api";
import GiftCodeBox from "@/components/GiftCodeBox";
import PlusBadge, { PlusSeal } from "@/components/PlusBadge";
import { Busy, ListSkeleton } from "@/components/Skeleton";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { THEMES, isPremiumTheme } from "@/lib/themes";
import { SOUNDS } from "@/lib/writingModes";
import { buttonPrimary, card, pageWide, pageY, sectionGap } from "@/lib/ui";
import { useI18n } from "@/lib/i18n";

type Interval = "month" | "year";
type Plans = { configured: boolean; month: { amount: number; currency: string } | null; year: { amount: number; currency: string } | null };

function money(amount: number, currency: string, locale: string) {
  return new Intl.NumberFormat(locale, { style: "currency", currency: currency.toUpperCase(), maximumFractionDigits: amount % 100 === 0 ? 0 : 2 }).format(amount / 100);
}

const REASONS: Record<string, string> = {
  theme: "Seçtiğin tema Booktions Plus ile açılır.",
  sound: "Seçtiğin yazma sesi Booktions Plus ile açılır.",
};

function Perk({ icon: Icon, title, children }: { icon: typeof Palette; title: string; children: React.ReactNode }) {
  return (
    <li className={`${card} flex gap-4`}>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-caramel-soft text-caramel">
        <Icon aria-hidden="true" className="h-5 w-5" />
      </span>
      <div className="min-w-0">
        <h3 className="font-display text-xl">{title}</h3>
        <div className="mt-1 text-sm leading-relaxed text-muted">{children}</div>
      </div>
    </li>
  );
}

function Membership() {
  const { t, locale } = useI18n();
  const params = useSearchParams();
  const showToast = useToast();
  const { isAuthenticated, isLoading } = useConvexAuth();
  const plus = useQuery(api.plus.mine, {});
  const loadPlans = useAction(api.billing.plans);
  const checkout = useAction(api.billing.createCheckout);
  const portal = useAction(api.billing.createPortal);
  const [plans, setPlans] = useState<Plans | null>(null);
  const [interval, setInterval] = useState<Interval>("year");
  const [busy, setBusy] = useState(false);
  const reason = params.get("for");
  const justPaid = params.get("paid") === "1";
  const giftCode = params.get("code") ?? "";

  useEffect(() => {
    let alive = true;
    void loadPlans({}).then((result) => alive && setPlans(result)).catch(() => alive && setPlans({ configured: false, month: null, year: null }));
    return () => {
      alive = false;
    };
  }, [loadPlans]);

  async function go(action: () => Promise<string>) {
    setBusy(true);
    try {
      window.location.assign(await action());
    } catch (error) {
      showToast(toastErrorMessage(error));
      setBusy(false);
    }
  }

  const dateFormat = new Intl.DateTimeFormat(locale === "en" ? "en" : "tr", { day: "numeric", month: "long", year: "numeric" });
  const yearSaving =
    plans?.month && plans.year ? Math.round((1 - plans.year.amount / (plans.month.amount * 12)) * 100) : null;
  const premiumThemes = THEMES.filter((theme) => isPremiumTheme(theme.id));
  const plusSounds = SOUNDS.filter((sound) => sound.plus);

  return (
    <main className={`${pageWide} ${pageY}`}>
      <section className="text-center">
        <PlusSeal className="mx-auto h-24 w-24 drop-shadow-[0_14px_24px_rgba(143,98,32,0.35)]" />
        <p className="mt-5 text-xs font-semibold uppercase tracking-[0.2em] text-caramel">{t("Booktions Plus")}</p>
        <h1 className="mt-2 font-display text-5xl tracking-tight sm:text-6xl">{t("Yazdığın masaya biraz renk, biraz ses.")}</h1>
        <p className="mx-auto mt-4 max-w-xl text-muted">
          {t("Okumak ve yazmak ücretsiz kalır. Plus, masanı kendine göre döşeyenler ve Booktions'ı büyütenler içindir.")}
        </p>
      </section>

      {reason && REASONS[reason] && (
        <p role="status" className="mx-auto mt-8 max-w-xl rounded-2xl border border-caramel/50 bg-caramel-soft px-4 py-3 text-center text-sm">
          {t(REASONS[reason])}
        </p>
      )}
      {justPaid && !plus?.isPlus && (
        <p role="status" className="mx-auto mt-8 max-w-xl rounded-2xl border border-border bg-surface px-4 py-3 text-center text-sm">
          {t("Ödemen alındı. Üyeliğin birkaç saniye içinde açılır; bu sayfa kendiliğinden güncellenir.")}
        </p>
      )}

      {/* Where the writer stands. */}
      <section className="mx-auto mt-10 max-w-3xl sm:mt-12">
        {plus === undefined || isLoading ? (
          <Busy label={t("Yükleniyor…")}>
            <ListSkeleton rows={2} />
          </Busy>
        ) : plus.isPlus ? (
          <div className="rounded-2xl border border-caramel/60 bg-[linear-gradient(135deg,var(--caramel-soft),var(--surface))] p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-3">
              <PlusBadge />
              <h2 className="font-display text-3xl">{t("Plus üyesisin. Teşekkürler!")}</h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              {plus.provider === "admin"
                ? plus.currentPeriodEnd
                  ? t("Booktions ekibi sana {date} tarihine kadar Plus hediye etti.", { date: dateFormat.format(plus.currentPeriodEnd) })
                  : t("Booktions ekibi sana Plus hediye etti.")
                : plus.cancelAtPeriodEnd && plus.currentPeriodEnd
                  ? t("Üyeliğin {date} tarihinde sona erecek; o güne kadar her şey açık.", { date: dateFormat.format(plus.currentPeriodEnd) })
                  : plus.currentPeriodEnd
                    ? t("{plan} üyelik; bir sonraki yenileme {date}.", {
                        plan: plus.interval === "year" ? t("Yıllık") : t("Aylık"),
                        date: dateFormat.format(plus.currentPeriodEnd),
                      })
                    : t("Üyeliğin aktif.")}
              {plus.status === "past_due" && <> {t("Son ödemen alınamadı; kartını güncellersen her şey olduğu gibi devam eder.")}</>}
            </p>
            {plus.hasCustomer && (
              <button type="button" disabled={busy} onClick={() => void go(() => portal({}))} className={`${buttonPrimary} mt-6`}>
                {t("Üyeliği yönet")}
              </button>
            )}
          </div>
        ) : !plans ? (
          <Busy label={t("Yükleniyor…")}>
            <ListSkeleton rows={2} />
          </Busy>
        ) : !plans.configured ? (
          <div className="rounded-2xl border border-dashed border-border p-8 text-center">
            <h2 className="font-display text-2xl">{t("Plus çok yakında")}</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">
              {t("Ödeme henüz açılmadı. Açıldığında bu sayfadan üye olabilirsin; o güne kadar yazmaya ücretsiz devam.")}
            </p>
          </div>
        ) : (
          <div>
            <SegmentTrack indicator="bg-accent" role="radiogroup" aria-label={t("Ödeme dönemi")} className="mx-auto flex w-fit border border-border bg-surface !p-[3px] text-sm">
              {(["month", "year"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={interval === option}
                  onClick={() => setInterval(option)}
                  className={`whitespace-nowrap px-5 transition-[background-color,color,transform] duration-150 active:scale-[0.97] ${interval === option ? "text-accent-contrast" : "text-muted hover:text-foreground"}`}
                >
                  {option === "month" ? t("Aylık") : t("Yıllık")}
                  {option === "year" && yearSaving && yearSaving > 0 ? <span className="ml-1.5 text-[11px] opacity-90">−%{yearSaving}</span> : null}
                </button>
              ))}
            </SegmentTrack>
            <div className="mt-6 rounded-2xl border border-border bg-surface p-7 text-center sm:p-9">
              <p className="font-display text-6xl tabular-nums">
                {(() => {
                  const price = interval === "year" ? plans.year : plans.month;
                  return price ? money(price.amount, price.currency, locale === "en" ? "en" : "tr") : "—";
                })()}
              </p>
              <p className="mt-1 text-sm text-muted">{interval === "year" ? t("yılda bir; istediğin zaman bırakabilirsin") : t("ayda bir; istediğin zaman bırakabilirsin")}</p>
              {isAuthenticated ? (
                <button type="button" disabled={busy} onClick={() => void go(() => checkout({ interval }))} className={`${buttonPrimary} mt-6 !h-12 !px-8 !text-base`}>
                  {busy ? t("Ödeme sayfası açılıyor…") : t("Plus'a geç")}
                </button>
              ) : (
                <Link href="/sign-in?next=%2Fmembership" className={`${buttonPrimary} mt-6 !h-12 !px-8 !text-base`}>
                  {t("Giriş yap ve Plus'a geç")}
                </Link>
              )}
              <p className="mt-3 text-xs text-muted">{t("Ödeme Stripe üzerinden güvenle alınır; kart bilgin bizde tutulmaz.")}</p>
            </div>
          </div>
        )}
      </section>

      {/* A gift code opens Plus without paying. */}
      {!plus?.isPlus && !isLoading && <GiftCodeBox initialCode={giftCode} signedIn={isAuthenticated} />}

      {/* What it holds. */}
      <section className={sectionGap}>
        <h2 className="text-center font-display text-3xl">{t("Plus ile neler açılır?")}</h2>
        <ul className="mt-8 grid gap-4 md:grid-cols-2" data-stagger>
          <Perk icon={Palette} title={t("Tüm renk temaları")}>
            <p>{t("Booktions'ın açık ve koyu hali herkese ücretsiz. Plus ile {n} tema daha: Çilek'ten Terminal'e.", { n: premiumThemes.length })}</p>
            <div className="mt-3 flex flex-wrap gap-1.5" aria-hidden="true">
              {premiumThemes.map((theme) => (
                <span key={theme.id} title={t(theme.label)} className="h-5 w-5 rounded-full border border-black/10" style={{ background: `linear-gradient(135deg, ${theme.swatch[0]} 50%, ${theme.swatch[1]} 50%)` }} />
              ))}
            </div>
          </Perk>
          <Perk icon={Headphones} title={t("Tüm yazma sesleri")}>
            <p>{t("Sessiz, daktilo, yumuşak tuş ve kalem ücretsiz. Plus ile şunlar da gelir:")}</p>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {plusSounds.map((sound) => (
                <li key={sound.id} className="rounded-full bg-accent-soft/60 px-2.5 py-0.5 text-xs text-foreground">{t(sound.label)}</li>
              ))}
            </ul>
          </Perk>
          <Perk icon={MessageCircle} title={t("Yöneticilerle öncelikli konuşma")}>
            {t("Destek mesajların ekibin kutusunda Plus rozetiyle görünür.")}
          </Perk>
          <Perk icon={Check} title={t("Plus rozeti")}>
            <p>{t("Adının yanında altın Plus mührü durur; profilinde, istek listesinde ve mesajlarda görünür.")}</p>
            <p className="mt-3"><PlusBadge /></p>
          </Perk>
        </ul>
      </section>

      <p className="mt-12 text-center text-sm text-muted sm:mt-16">
        {t("Soruların mı var?")}{" "}
        <Link href="/support" className="link-draw text-accent">{t("Bize yaz")}</Link>
        {" · "}
        <Link href="/wishlist" className="link-draw text-accent">{t("İstek listesi")}</Link>
      </p>
    </main>
  );
}

export default function MembershipPage() {
  // useSearchParams needs a Suspense boundary.
  return (
    <Suspense>
      <Membership />
    </Suspense>
  );
}
