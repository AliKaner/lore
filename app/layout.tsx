import type { Metadata, Viewport } from "next";
import { SITE_NAME, SITE_TEXT, SITE_URL, TITLE_TEMPLATE } from "@/lib/site";
import { HIDDEN, ogLocale } from "@/lib/seo";
import { Suspense, type ReactNode } from "react";
import { fontVariables } from "./fonts";
import { ConvexAuthNextjsServerProvider } from "@/lib/convexAuth";
import ImageFade from "@/components/ImageFade";
import Header from "@/components/Header";
import { OwlTransitionProvider } from "@/components/OwlTransition";
import Footer from "@/components/Footer";
import { WritingRoomPanel } from "@/components/WritingRoom";
import OfflineNotice from "@/components/OfflineNotice";
import PlusWelcome from "@/components/PlusWelcome";
import ServiceWorker from "@/components/ServiceWorker";
import ToastProvider from "@/components/Toaster";
import ScrollLock from "@/components/ScrollLock";
import { ThemeSync } from "@/components/ThemePicker";
import LocaleSync from "@/components/LocaleSync";
import { THEME_BOOT_SCRIPT } from "@/lib/themes";
import { cookies, headers } from "next/headers";
import { I18nProvider } from "@/lib/i18n";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "@/lib/locale";
import "./globals.css";

// The reader's language: their choice (a cookie), else English.
async function currentLocale(): Promise<Locale> {
  const chosen = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(chosen) ? chosen : DEFAULT_LOCALE;
}

// What every page inherits. The pages that are meant to be found (landing,
// discover, a writing, a profile…) set their own title, description,
// canonical address, cards and `robots: index`; any page that says nothing
// is the writer's desk or a settings screen and stays out of search engines.
export async function generateMetadata(): Promise<Metadata> {
  const locale = await currentLocale();
  const text = SITE_TEXT[locale];
  return {
    metadataBase: new URL(SITE_URL),
    title: { default: text.title, template: TITLE_TEMPLATE },
    description: text.description,
    applicationName: SITE_NAME,
    keywords: [
      "writing app", "novel writing", "write a novel", "poetry", "worldbuilding", "branching story",
      "story map", "character profiles", "writing platform", "free writing software",
      "roman yaz", "şiir yaz", "dallanan hikâye", "yazı platformu",
    ],
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: text.title,
      description: text.description,
      locale: ogLocale(locale),
      alternateLocale: [ogLocale(locale === "tr" ? "en" : "tr")],
    },
    twitter: { card: "summary_large_image", title: text.title, description: text.description },
    robots: HIDDEN,
    formatDetection: { telephone: false, email: false, address: false },
    appleWebApp: { title: SITE_NAME, capable: true, statusBarStyle: "default" },
  };
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f6fb" },
    { media: "(prefers-color-scheme: dark)", color: "#0f1939" },
  ],
  colorScheme: "light dark",
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await currentLocale();
  // The nonce proxy.ts put in this request's Content-Security-Policy.
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang={locale}
      className={`${fontVariables} h-full`}
      // The boot script sets the theme attributes before React hydrates.
      suppressHydrationWarning
    >
      <head>
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <Suspense>
          <ConvexAuthNextjsServerProvider>
            <I18nProvider initialLocale={locale}>
              <ToastProvider>
                <OwlTransitionProvider>
                  <ThemeSync />
                  <LocaleSync />
                  <ScrollLock />
                  <ImageFade />
                  <Header />
                  <div className="flex-1 overflow-x-clip">{children}</div>
                  <Footer />
                  <WritingRoomPanel />
                  <OfflineNotice />
                  <PlusWelcome />
                  <ServiceWorker />
                </OwlTransitionProvider>
              </ToastProvider>
            </I18nProvider>
          </ConvexAuthNextjsServerProvider>
        </Suspense>
      </body>
    </html>
  );
}
