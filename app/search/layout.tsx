import type { ReactNode } from "react";
import { getT } from "@/lib/serverI18n";
import { LINKS_ONLY } from "@/lib/seo";

// Not a result for a search engine to list (what it shows depends on the
// visitor), but its links may be followed.
export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Ara"), description: t("Booktions'ta yazı, bölüm ve yazar ara."), robots: LINKS_ONLY };
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
