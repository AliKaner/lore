import { apiSignUp, expect, signIn, test } from "./helpers";

// What a browser is told about a page: the Content-Security-Policy as a map of directive -> sources.
function directives(csp: string): Record<string, string[]> {
  return Object.fromEntries(
    csp
      .split(";")
      .map((part) => part.trim().split(/\s+/u))
      .filter(([name]) => name)
      .map(([name, ...sources]) => [name, sources]),
  );
}

const nonceOf = (sources: string[]) => sources.find((source) => source.startsWith("'nonce-"))?.slice("'nonce-".length, -1);

test.describe("security smoke", () => {
  test("pages carry a Content-Security-Policy with a fresh nonce and cannot be framed", async ({ request }) => {
    const nonces = new Set<string>();
    for (const path of ["/", "/sign-in", "/discover", "/privacy", "/book/none"]) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      const headers = response.headers();
      expect(headers["x-frame-options"], path).toBe("DENY");
      expect(headers["x-content-type-options"], path).toBe("nosniff");

      const policy = directives(headers["content-security-policy"] ?? "");
      expect(policy["default-src"], path).toEqual(["'self'"]);
      expect(policy["frame-ancestors"], path).toEqual(["'none'"]);
      expect(policy["object-src"], path).toEqual(["'none'"]);
      expect(policy["base-uri"], path).toEqual(["'self'"]);
      expect(policy["form-action"], path).toEqual(["'self'"]);
      // Scripts run on the page's nonce, never on "any inline script".
      expect(policy["script-src"], path).not.toContain("'unsafe-inline'");
      const nonce = nonceOf(policy["script-src"] ?? []);
      expect(nonce, `${path} has a script nonce`).toBeTruthy();
      nonces.add(nonce!);
      // ...and the page's own scripts carry that very nonce.
      expect(await response.text(), path).toContain(`nonce="${nonce}"`);
    }
    // A new nonce for every request, or it protects nothing.
    expect(nonces.size).toBe(5);
  });

  test("a signed-out sign-in page with a hostile ?next= is just a sign-in page", async ({ request }) => {
    const response = await request.get("/sign-in?next=%2F%09%2Fevil.com", { maxRedirects: 0 });
    expect(response.status()).toBe(200);
    expect(response.headers()["location"]).toBeUndefined();
  });

  test("?next= never sends a writer off the site, signing in or already signed in", async ({ page, browser, baseURL, accounts }) => {
    const origin = new URL(baseURL!).origin;
    const account = accounts.create();
    await apiSignUp(account);

    // Anything that reaches an outside host is noted and answered with nothing.
    const reached: string[] = [];
    const watch = async (target: typeof page) =>
      target.route(/^https?:\/\/(evil\.com|attacker\.example)(\/|$)/u, (route) => {
        reached.push(route.request().url());
        return route.fulfill({ status: 200, contentType: "text/html", body: "off the site" });
      });
    await watch(page);

    // Signing in on the sign-in page whose address carries a hostile next: the writer ends on their own desk.
    await signIn(page, account, "/\t/evil.com");
    await expect(page).toHaveURL(`${origin}/my-writing`);

    // Signed in, the sign-in address itself bounces on the server. Each of these is a way of spelling "another site".
    const hostile = ["/\t/evil.com", "//evil.com", "/\\evil.com", "https://evil.com/phish", "/..//evil.com", "/\n/evil.com", "javascript:alert(1)", "http://attacker.example"];
    for (const next of hostile) {
      await page.goto(`/sign-in?next=${encodeURIComponent(next)}`);
      expect(new URL(page.url()).origin, `next=${JSON.stringify(next)}`).toBe(origin);
      await expect(page, `next=${JSON.stringify(next)}`).toHaveURL(`${origin}/my-writing`);
    }

    // A real destination on this site is still honoured, so the above is the check doing its job and not a page that always says no.
    await page.goto(`/sign-in?next=${encodeURIComponent("/account")}`);
    await expect(page).toHaveURL(`${origin}/account`);

    // The same check from the other end: a signed-out visitor signing in with a hostile next.
    const visitor = await browser.newContext();
    try {
      const reader = await visitor.newPage();
      await watch(reader);
      await signIn(reader, account, "//evil.com");
      await expect(reader).toHaveURL(`${origin}/my-writing`);
    } finally {
      await visitor.close();
    }

    expect(reached).toEqual([]);
  });
});
