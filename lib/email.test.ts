import { describe, expect, test } from "vitest";
import { isValidEmail, maskEmail, normalizeEmail } from "@/lib/email";

describe("normalizeEmail", () => {
  test("trims and lower-cases, so two spellings of one mailbox are one address", () => {
    expect(normalizeEmail("  Ada.Lovelace@Example.COM \n")).toBe("ada.lovelace@example.com");
  });
});

describe("isValidEmail", () => {
  test.each(["ada@example.com", "a.b+tag@sub.example.co.uk", "o'brien@example.org", "x@xn--bcher-kva.example", "a_b-c@e-x.io", "1@2.com"])("%s is fine", (address) =>
    expect(isValidEmail(address)).toBe(true),
  );

  test.each([
    "",
    "ada",
    "ada@",
    "@example.com",
    "ada@example",
    "ada@@example.com",
    "ada@exa mple.com",
    "ada @example.com",
    ".ada@example.com",
    "ada.@example.com",
    "a..da@example.com",
    "ada@-example.com",
    "ada@example-.com",
    "ada@example..com",
    "ada@example.c",
    "ada@example.123",
    "ada@example.com\nBcc: x@y.zz",
    "ada@example.com\r",
    "<ada@example.com>",
    "\"ada\"@example.com",
    "adá@example.com",
    "ada@exámple.com",
    `${"a".repeat(65)}@example.com`,
    `ada@${"a".repeat(64)}.com`,
    `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(63)}.${"e".repeat(60)}`,
  ])("%j is refused", (address) => expect(isValidEmail(address)).toBe(false));
});

describe("maskEmail", () => {
  test("keeps the first letter and the domain", () => {
    expect(maskEmail("ada@example.com")).toBe("a***@example.com");
  });
  test("never fails on odd input", () => {
    expect(maskEmail("")).toBe("***");
    expect(maskEmail("@x.com")).toBe("***");
  });
});
