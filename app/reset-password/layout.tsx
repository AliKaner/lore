import type { ReactNode } from "react";
import { getT } from "@/lib/serverI18n";
import { HIDDEN } from "@/lib/seo";

// The address carries a secret token: never indexed, and no referrer leaves
// this page.
export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Yeni şifre seç"), robots: HIDDEN, referrer: "no-referrer" as const };
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
