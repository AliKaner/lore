import type { ReactNode } from "react";
import { getT } from "@/lib/serverI18n";
import { pageMetadata } from "@/lib/seo";

// The page is a client component, so its title, description and canonical
// address come from this layout.
export async function generateMetadata() {
  const { t, locale } = await getT();
  return pageMetadata({ title: t("Kullanım Şartları"), description: t("Booktions'u kullanırken geçerli şartlar: hesabın, yazıların ve topluluk kuralları."), path: "/terms", locale });
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
