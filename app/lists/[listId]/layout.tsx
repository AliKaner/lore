import type { Metadata } from "next";
import type { ReactNode } from "react";

// A reading list is shared by its link, like a writing: public ones open to
// anyone who has it, none of them for search engines (a private list is not
// readable by a crawler anyway, and must not be found by its address).
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default function ListLayout({ children }: { children: ReactNode }) {
  return children;
}
