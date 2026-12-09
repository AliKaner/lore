import type { Metadata } from "next";
import type { ReactNode } from "react";

// The invitation's address is the secret: keep it out of search engines and
// out of any Referer header (next.config.ts also sends Referrer-Policy:
// no-referrer for this route).
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function BetaLayout({ children }: { children: ReactNode }) {
  return children;
}
