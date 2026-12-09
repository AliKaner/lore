import { describe, expect, it } from "vitest";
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
