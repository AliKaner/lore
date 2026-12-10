import { headers } from "next/headers";
import { jsonLdString } from "@/lib/seo";

// Structured data for search engines and AI assistants. The script carries the
// request's CSP nonce (proxy.ts, as the theme boot script in app/layout.tsx
// does) so it stays allowed if the policy ever starts to cover data blocks.
export default async function JsonLd({ data }: { data: unknown }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return <script type="application/ld+json" nonce={nonce} dangerouslySetInnerHTML={{ __html: jsonLdString(data) }} />;
}
