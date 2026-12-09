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
