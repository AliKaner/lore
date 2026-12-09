import { describe, expect, test } from "vitest";
import { classifySaveError, retries, retryDelay } from "@/lib/autosaveRetry";

const server = (message: string) =>
  new Error(`[CONVEX M(chapters:update)] [Request ID: abc] Server Error\nUncaught Error: ${message}\n    at handler`);

describe("autosave retries", () => {
  test("backs off from two seconds to a minute", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 20].map(retryDelay)).toEqual([2000, 4000, 8000, 16000, 32000, 60000, 60000, 60000]);
    expect(retryDelay(0)).toBe(2000);
  });

  test("only a lost connection is tried again", () => {
    expect(classifySaveError(new TypeError("Failed to fetch"))).toBe("network");
    expect(classifySaveError(new Error("Connection lost while action was in flight"))).toBe("network");
    expect(retries("network")).toBe(true);
  });

  test("answers from the server stop the retries", () => {
    expect(classifySaveError(server("Bu bölümü düzenleyemezsin."))).toBe("permission");
    expect(classifySaveError(server("Giriş yapmalısın."))).toBe("permission");
    expect(classifySaveError(server("Bölüm bulunamadı."))).toBe("notFound");
    expect(classifySaveError(server("Çok hızlı gidiyorsun, birazdan tekrar dene."))).toBe("rateLimit");
    expect(classifySaveError(server("Bu bölüm çok uzun; daha küçük bölümlere ayır."))).toBe("rejected");
    for (const failure of ["permission", "notFound", "rateLimit", "rejected"] as const) expect(retries(failure)).toBe(false);
  });
});

import { serverMessage, type SaveFailure } from "@/lib/autosaveRetry";

describe("serverMessage", () => {
  test("takes the first line after 'Uncaught Error:' and trims it", () => {
    expect(serverMessage(server("  Bölüm bulunamadı.  "))).toBe("Bölüm bulunamadı.");
    expect(serverMessage(new Error("x\nUncaught Error: ilk satır\nikinci satır"))).toBe("ilk satır");
  });

  test("a string error is read like an Error", () => {
    expect(serverMessage("Uncaught Error: Giriş yapmalısın.")).toBe("Giriş yapmalısın.");
  });

  test("anything the server did not say on purpose has no message", () => {
    for (const value of [null, undefined, 42, {}, { message: "Uncaught Error: x" }, new Error("Failed to fetch"), new Error(""), "", "Server Error"]) {
      expect(serverMessage(value), String(value)).toBeNull();
    }
  });
});

describe("classifySaveError: table", () => {
  const cases: [string, SaveFailure][] = [
    ["Çok hızlı gidiyorsun", "rateLimit"],
    ["Rate limit exceeded", "rateLimit"],
    ["Bölüm bulunamadı.", "notFound"],
    ["Chapter not found", "notFound"],
    ["Giriş yapmalısın.", "permission"],
    ["Bunu yapamazsın.", "permission"],
    ["Yazar bunu gizledi.", "permission"],
    ["Yalnızca yazar düzenleyebilir.", "permission"],
    ["Not authorized", "permission"],
    ["Unauthenticated", "permission"],
    ["Bu bölüm çok uzun.", "rejected"],
    ["Beklenmedik bir şey oldu", "rejected"],
    // The first matching group wins: a message with several clues is its earliest.
    ["Çok hızlı: bölüm bulunamadı", "rateLimit"],
    ["Bölüm bulunamadı, düzenleyemezsin", "notFound"],
  ];

  test.each(cases)("%s → %s", (message, expected) => {
    expect(classifySaveError(server(message))).toBe(expected);
  });

  test("the same answer arrives as a plain string too", () => {
    expect(classifySaveError("Uncaught Error: Bölüm bulunamadı.")).toBe("notFound");
  });

  test("anything that is not an answer from the app is the connection", () => {
    for (const value of [null, undefined, "timeout", new Error("NetworkError when attempting to fetch resource."), {}, 0]) {
      expect(classifySaveError(value)).toBe("network");
    }
  });

  test("exactly one kind of failure is worth retrying", () => {
    const all: SaveFailure[] = ["network", "rateLimit", "notFound", "permission", "rejected"];
    expect(all.filter(retries)).toEqual(["network"]);
  });
});

describe("retryDelay: invariants", () => {
  test("never falls, never passes a minute, starts at two seconds and doubles until the cap", () => {
    let last = 0;
    for (let n = 1; n <= 80; n++) {
      const d = retryDelay(n);
      expect(d).toBeGreaterThanOrEqual(last);
      expect(d).toBeLessThanOrEqual(60_000);
      if (n > 1 && d < 60_000) expect(d).toBe(retryDelay(n - 1) * 2);
      last = d;
    }
    expect(retryDelay(1)).toBe(2000);
  });

  test("a negative or enormous count stays inside the range", () => {
    expect(retryDelay(-5)).toBe(2000);
    expect(retryDelay(100_000)).toBe(60_000);
    expect(retryDelay(Number.MAX_SAFE_INTEGER)).toBe(60_000);
  });
});
