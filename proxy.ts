import { NextResponse, type NextRequest } from "next/server";
import { convexAuthNextjsProxy, nextjsProxyRedirect } from "@/lib/convexAuth";
import { buildCsp, newNonce } from "@/lib/csp";
import { safeNext } from "@/lib/safeNext";
import { OPEN_FILES, PUBLIC_PAGES } from "@/lib/publicRoutes";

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
