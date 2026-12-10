import { DEFAULT_LOCALE } from "@/lib/locale";
import { OG_SIZE, cardImage } from "@/lib/og";
import { profileForShare } from "@/lib/shareMeta";
import { trimDescription } from "@/lib/seo";
import { translate } from "@/lib/translate";

export const alt = "Booktions profile";
export const size = OG_SIZE;
export const contentType = "image/png";
// Stops showing a profile soon after it is changed (lib/og.tsx).
export const revalidate = 600;

// The card a shared writer's page shows: their name, their bio and how many
// writings they have open.
export default async function Image({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const profile = await profileForShare(userId);
  const t = (text: string) => translate(DEFAULT_LOCALE, text);
  if (!profile) return cardImage({ eyebrow: t("Her yazıya kendi masası"), title: "Booktions" }, DEFAULT_LOCALE);
  return cardImage(
    {
      eyebrow: t("Yazar profili"),
      title: profile.name,
      body: profile.bio ? trimDescription(profile.bio, 140) : undefined,
      footer: profile.bookCount > 0 ? translate(DEFAULT_LOCALE, "{n} yazı", { n: profile.bookCount }) : undefined,
    },
    DEFAULT_LOCALE,
  );
}
