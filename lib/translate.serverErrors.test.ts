import { describe, expect, test } from "vitest";
import { translate } from "@/lib/translate";

// Convex wraps what a function throws; the toaster and inline errors hand the
// whole wrapped text to `translate`, which has to show the bare message.
const wrapped = (message: string) =>
  `[CONVEX M(books:update)] [Request ID: 8f2a] Server Error\nUncaught Error: ${message}\n    at handler (../convex/books.ts:12:9)\n\n  Called by client`;

describe("server errors through translate", () => {
  test("Turkish shows the bare message, not the wrapper or the stack", () => {
    expect(translate("tr", wrapped("Giriş yapmalısın."))).toBe("Giriş yapmalısın.");
  });

  test("English finds the translation of the bare message", () => {
    expect(translate("en", wrapped("Giriş yapmalısın."))).toBe("You need to sign in.");
  });

  test("a wrapped message with {placeholders} is filled in both languages", () => {
    expect(translate("tr", wrapped("{n} kelime"), { n: 2 })).toBe("2 kelime");
    expect(translate("en", wrapped("{n} kelime"), { n: 2 })).toBe("2 words");
  });

  test("a message that merely mentions errors is left alone", () => {
    expect(translate("tr", "Server Error: bağlantı koptu")).toBe("Server Error: bağlantı koptu");
    expect(translate("en", "Server Error: bağlantı koptu")).toBe("Server Error: bağlantı koptu");
  });

  test("only the first line after 'Uncaught Error:' is the message", () => {
    expect(translate("tr", "Uncaught Error: ilk satır\nikinci satır")).toBe("ilk satır");
  });
});
