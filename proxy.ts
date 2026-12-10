import { NextResponse, type NextRequest } from "next/server";
import { convexAuthNextjsProxy, nextjsProxyRedirect } from "@/lib/convexAuth";
import { buildCsp, newNonce } from "@/lib/csp";
import { safeNext } from "@/lib/safeNext";

// Pages a signed-out visitor may open. Everything else is the writer's desk
// and sends them to sign in first. Reading a writing through a shared link
// (`/book/<id>` and its chapters) stays open — that's how writings are
// shared while the community is closed; Convex still hides private ones.
const PUBLIC_PAGES = [
  /^\/$/,
  /^\/sign-in$/,
  /^\/discover$/,
  /^\/books$/,
  // Search: what a signed-out visitor finds is only what is public.
  /^\/search$/,
  /^\/book\/[^/]+$/,
  /^\/book\/[^/]+\/chapter\/[^/]+$/,
  /^\/book\/[^/]+\/world\/[^/]+$/,
  // A reading list is shared by its link; Convex hides the private ones.
  /^\/lists\/[^/]+$/,
  // A beta reading invitation says whose writing it is before asking to sign in.
  /^\/beta\/[^/]+$/,
  // Legal pages: readable by anyone, signed in or not.
  /^\/privacy$/,
  // What Plus is and costs: anyone may look before signing in.
  /^\/membership$/,
  /^\/terms$/,
];

// Files for crawlers and link previews (WhatsApp, X…), static sounds, word
// lists, spelling dictionaries, cover pictures and the offline worker with
// its fallback page: never behind sign-in. The preview cards are matched
// exactly (the site's and a writing's own), so no other path ending in
// "opengraph-image" slips past sign-in.
const OPEN_FILES =
  /^\/(?:opengraph|twitter)-image$|^\/book\/[^/]+\/(?:opengraph|twitter)-image$|^\/(?:icon\.svg|apple-icon|manifest\.webmanifest|sitemap\.xml|robots\.txt|llms(?:-full)?\.txt|sw\.js|offline\.html)$|^\/(?:sounds|words|dict|covers)\//;

// Lets the request through with this request's Content-Security-Policy: on the
// request, so Next stamps the nonce on its scripts, and on the response.
function withCsp(request: NextRequest) {
  const nonce = newNonce();
  const csp = buildCsp({
    nonce,
    dev: process.env.NODE_ENV === "development",
    convexUrl: process.env.NEXT_PUBLIC_CONVEX_URL,
  });
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export default convexAuthNextjsProxy(async (request, { isAuthenticated }) => {
  const { pathname, searchParams } = request.nextUrl;
  if (OPEN_FILES.test(pathname)) return withCsp(request);
  const signedIn = await isAuthenticated();

  if (signedIn && (pathname === "/" || pathname === "/sign-in")) {
    const target = pathname === "/sign-in" ? safeNext(searchParams.get("next")) : "/my-writing";
    return nextjsProxyRedirect(request, target);
  }

  if (!signedIn && !PUBLIC_PAGES.some((page) => page.test(pathname))) {
    return nextjsProxyRedirect(request, `/sign-in?next=${encodeURIComponent(pathname)}`);
  }

  return withCsp(request);
});

export const config = {
  matcher: ["/((?!auth(?:/|$)|_next/static|_next/image|favicon.ico).*)"],
};
