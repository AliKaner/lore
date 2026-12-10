import type { ReactNode } from "react";
import { getT } from "@/lib/serverI18n";
import { pageMetadata } from "@/lib/seo";

// The page is a client component, so its title, description and canonical
// address come from this layout.
export async function generateMetadata() {
  const { t, locale } = await getT();
  return pageMetadata({ title: t("Keşfet"), description: t("Roman, öykü, şiir, köşe yazısı ve daha fazlası: Booktions'ta yazarların herkese açtığı yazıları keşfet."), path: "/discover", locale });
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
