import type { MetadataRoute } from "next";
import { getT } from "@/lib/serverI18n";

// Lets Booktions be added to a phone's home screen like an app.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { t, locale } = await getT();
  return {
    id: "/",
    name: "Booktions",
    short_name: "Booktions",
    categories: ["books", "productivity", "education"],
    description: t("Her yazıya kendi masası: roman, öykü, şiir, köşe yazısı, röportaj ve günlük için yazı platformu."),
    start_url: "/my-writing",
    display: "standalone",
    background_color: "#f4f6fb",
    theme_color: "#0f1939",
    lang: locale,
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png" },
    ],
  };
}
