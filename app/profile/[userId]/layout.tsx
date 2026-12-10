import type { Metadata } from "next";
import type { ReactNode } from "react";
import JsonLd from "@/components/JsonLd";
import { profileJsonLd } from "@/lib/jsonLd";
import { HIDDEN, pageMetadata } from "@/lib/seo";
import { profileForShare } from "@/lib/shareMeta";
import { getT } from "@/lib/serverI18n";

// A writer's page, found by search engines once the writer has something
// open to read. One that has none yet, or does not exist, says "noindex".
export async function generateMetadata({
  params,
}: {
  params: Promise<{ userId: string }>;
}): Promise<Metadata> {
  const { userId } = await params;
  const [profile, { t, locale }] = await Promise.all([profileForShare(userId), getT()]);
  if (!profile) return { robots: HIDDEN };
  const meta = pageMetadata({
    title: profile.name,
    description: profile.bio ?? t("@{username} Booktions'ta yazıyor.", { username: profile.username }),
    path: `/profile/${userId}`,
    locale,
    type: "profile",
    ownCard: true,
  });
  return profile.indexable ? meta : { ...meta, robots: HIDDEN };
}

export default async function ProfileLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ userId: string }>;
}) {
  const { userId } = await params;
  const profile = await profileForShare(userId);
  return (
    <>
      {profile?.indexable && <JsonLd data={profileJsonLd(profile)} />}
      {children}
    </>
  );
}
