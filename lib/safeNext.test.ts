import { describe, expect, it, test } from "vitest";
import { safeNext } from "./safeNext";

describe("safeNext", () => {
  it("keeps same-site paths with their query and hash", () => {
    expect(safeNext("/book/abc")).toBe("/book/abc");
    expect(safeNext("/book/abc/chapter/def?x=1&y=2#top")).toBe("/book/abc/chapter/def?x=1&y=2#top");
    expect(safeNext("/search?q=a%20b")).toBe("/search?q=a%20b");
  });

  it("falls back for empty, home and sign-in targets", () => {
    expect(safeNext(null)).toBe("/my-writing");
    expect(safeNext("")).toBe("/my-writing");
    expect(safeNext("/")).toBe("/my-writing");
    expect(safeNext("/sign-in?next=/x")).toBe("/my-writing");
    expect(safeNext("/", "/home")).toBe("/home");
  });

  it("rejects other origins and protocol-relative forms", () => {
    for (const value of [
      "https://evil.com",
      "http://evil.com/x",
      "javascript:alert(1)",
      "evil.com",
      "//evil.com",
      "///evil.com",
      "/\\evil.com",
      "/\\/evil.com",
      "\\\\evil.com",
    ]) {
      expect(safeNext(value), value).toBe("/my-writing");
    }
  });

  it("rejects tabs, newlines and other control characters, which browsers strip", () => {
    for (const value of [
      "/\t/evil.com",
      "/\n/evil.com",
      "/\r/evil.com",
      "/\u0000/evil.com",
      "/\u007F/evil.com",
      "/\u0085/evil.com",
      "/a\tb",
      "/ok\\x",
    ]) {
      expect(safeNext(value), JSON.stringify(value)).toBe("/my-writing");
    }
  });

  it("keeps percent-encoded forms as plain same-site paths", () => {
    // A browser does not decode these before resolving, so they stay on this site.
    expect(safeNext("/%09/evil.com")).toBe("/%09/evil.com");
    expect(safeNext("/%2F/evil.com")).toBe("/%2F/evil.com");
    expect(safeNext("/%5Cevil.com")).toBe("/%5Cevil.com");
    expect(safeNext("/%0a/evil.com")).toBe("/%0a/evil.com");
    for (const value of ["/%09/evil.com", "/%2F/evil.com", "/%5Cevil.com"]) {
      expect(safeNext(value).startsWith("//")).toBe(false);
    }
  });

  it("rejects dot segments that normalise into a protocol-relative URL", () => {
    expect(safeNext("/..//evil.com")).toBe("/my-writing");
    expect(safeNext("/.//evil.com")).toBe("/my-writing");
    expect(safeNext("/a/../..//evil.com")).toBe("/my-writing");
    expect(safeNext("/a/../b")).toBe("/b");
  });

  it("never returns a value that resolves off the site", () => {
    for (const value of ["/\t/evil.com", "/..//evil.com", "//evil.com", "/%09/evil.com", "/\\evil.com", "/a?next=//evil.com"]) {
      const out = safeNext(value);
      expect(new URL(out, "https://booktions.test").origin, value).toBe("https://booktions.test");
    }
  });
});

describe("safeNext: open-redirect table", () => {
  const FALLBACK = "/my-writing";
  const onSite = (value: string) => new URL(safeNext(value), "https://booktions.test").origin === "https://booktions.test";

  test("absolute and scheme URLs in any spelling fall back", () => {
    for (const value of [
      "HTTPS://evil.com",
      "hTtP://evil.com",
      "https:evil.com",
      "https:/evil.com",
      "http:\\\\evil.com",
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "jav\tascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "ftp://evil.com",
      "file:///etc/passwd",
      "mailto:a@b.c",
      " /evil",
      " //evil.com",
      "\u00a0//evil.com",
      "%2F%2Fevil.com",
      "%2f%5cevil.com",
      "\uFF0F\uFF0Fevil.com",
      "@evil.com",
      "evil.com/path",
      "?next=/x",
      "#frag",
    ]) {
      expect(safeNext(value), JSON.stringify(value)).toBe(FALLBACK);
    }
  });

  test("any run of slashes and backslashes at the start falls back", () => {
    for (const lead of ["//", "///", "////", "/\\", "/\\\\", "\\/", "\\\\", "/\\/", "//\\"]) {
      expect(safeNext(`${lead}evil.com`), lead).toBe(FALLBACK);
      expect(safeNext(`${lead}evil.com/path?x=1`), lead).toBe(FALLBACK);
    }
  });

  test("control characters anywhere in the value, not only at the start, fall back", () => {
    for (const code of [0, 1, 8, 9, 10, 11, 12, 13, 31, 127, 128, 133, 159]) {
      const c = String.fromCharCode(code);
      expect(safeNext(`/a${c}b`), String(code)).toBe(FALLBACK);
      expect(safeNext(`/a?x=${c}`), String(code)).toBe(FALLBACK);
      expect(safeNext(`/a#${c}`), String(code)).toBe(FALLBACK);
      expect(safeNext(`/${c}`), String(code)).toBe(FALLBACK);
    }
  });

  test("a backslash anywhere falls back, in the path, query or hash", () => {
    for (const value of ["/a\\b", "/a?x=\\", "/a#\\evil.com", "/ok\\"]) expect(safeNext(value), value).toBe(FALLBACK);
  });

  test("percent-encoded and unusual characters stay as inert same-site paths", () => {
    for (const value of ["/%2F%2Fevil.com", "/%5C%5Cevil.com", "/a%00b", "/%E2%80%A8", "/a b", "/\u2028/evil.com", "/ünï/çöde", "/@evil.com", "/:evil.com", "/a?next=https://evil.com", "/a#//evil.com"]) {
      expect(onSite(value), JSON.stringify(value)).toBe(true);
      expect(safeNext(value).startsWith("//"), JSON.stringify(value)).toBe(false);
    }
  });

  test("an '@' or ':' in the first segment cannot turn the path into a host", () => {
    expect(safeNext("/@evil.com")).toBe("/@evil.com");
    expect(new URL(safeNext("/@evil.com"), "https://booktions.test").host).toBe("booktions.test");
    expect(new URL(safeNext("/https://evil.com"), "https://booktions.test").host).toBe("booktions.test");
  });

  test("dot segments are resolved, and escaping to the root or sign-in falls back", () => {
    expect(safeNext("/a/./b")).toBe("/a/b");
    expect(safeNext("/a/b/../c")).toBe("/a/c");
    expect(safeNext("/a/..")).toBe(FALLBACK);
    expect(safeNext("/..")).toBe(FALLBACK);
    expect(safeNext("/a/../sign-in")).toBe(FALLBACK);
    expect(safeNext("/%2e%2e//evil.com")).toBe(FALLBACK);
    expect(safeNext("/a/%2e%2e/..//evil.com")).toBe(FALLBACK);
  });

  test("the sign-in page itself is never a target, with any query or sub-path", () => {
    for (const value of ["/sign-in", "/sign-in/", "/sign-in?next=/a", "/sign-in#x", "/sign-in/x"]) expect(safeNext(value), value).toBe(FALLBACK);
  });

  test("the root with a query or hash is a real target, not 'the root'", () => {
    expect(safeNext("/?welcome=1")).toBe("/?welcome=1");
    expect(safeNext("/#top")).toBe("/#top");
  });

  test("the fallback is used as given, and only for refused values", () => {
    expect(safeNext("//evil.com", "/home")).toBe("/home");
    expect(safeNext("/book/1", "/home")).toBe("/book/1");
    expect(safeNext(undefined, "/home")).toBe("/home");
  });

  test("a very long value is kept whole when safe and refused when not, quickly", () => {
    const longPath = `/${"a".repeat(100_000)}`;
    const started = performance.now();
    expect(safeNext(longPath)).toBe(longPath);
    expect(safeNext(`//${"a".repeat(100_000)}`)).toBe(FALLBACK);
    expect(safeNext(`/${"..//".repeat(20_000)}evil.com`)).toBe(FALLBACK);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  test("is idempotent: a result fed back in stays the same", () => {
    for (const value of ["/book/abc?x=1#y", "/a/../b", "/a%20b", "/%2F%2Fx", "/?q=1"]) {
      const once = safeNext(value);
      expect(safeNext(once), value).toBe(once);
    }
  });

  test("over every short string of risky characters the result stays on this site and never starts '//' or '/\\'", () => {
    const alphabet = ["/", "\\", "\t", "\n", ".", "%", "a", "?", "#", ":", "@", " "];
    let count = 0;
    const visit = (prefix: string, depth: number) => {
      const out = safeNext(prefix);
      expect(onSite(prefix), JSON.stringify(prefix)).toBe(true);
      expect(out.startsWith("//") || out.startsWith("/\\"), JSON.stringify(prefix)).toBe(false);
      expect(out.startsWith("/"), JSON.stringify(prefix)).toBe(true);
      count++;
      if (depth === 0) return;
      for (const ch of alphabet) visit(prefix + ch, depth - 1);
    };
    for (const first of alphabet) visit(first, 3);
    expect(count).toBeGreaterThan(10_000);
  });
});
