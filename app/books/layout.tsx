import type { ReactNode } from "react";
import { getT } from "@/lib/serverI18n";
import { pageMetadata } from "@/lib/seo";

// The page is a client component, so its title, description and canonical
// address come from this layout.
export async function generateMetadata() {
  const { t, locale } = await getT();
  return pageMetadata({ title: t("Kitaplar"), description: t("Bölüm bölüm oku; istediğin bölümden kendi dalını aç ve hikâyeyi sen devam ettir."), path: "/books", locale });
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
