import type { ReactNode } from "react";
import { getT } from "@/lib/serverI18n";
import { HIDDEN } from "@/lib/seo";

// A form for people only, not a result for a search engine.
export async function generateMetadata() {
  const { t } = await getT();
  return { title: t("Şifremi unuttum"), robots: HIDDEN };
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
