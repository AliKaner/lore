import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

type Reply = { id: number; ok: boolean; wrong?: string[]; suggestions?: string[]; error?: string };

// The worker's global scope: it installs onmessage and answers with postMessage.
let scope: { onmessage?: (event: { data: unknown }) => Promise<void>; postMessage: ReturnType<typeof vi.fn> };
let fetched: string[];
let files: Record<string, string | number>;

async function boot() {
  vi.resetModules();
  fetched = [];
  scope = { postMessage: vi.fn() };
  vi.stubGlobal("self", scope);
  vi.stubGlobal("fetch", async (url: string) => {
    fetched.push(url);
    const body = files[url];
    return typeof body === "number" ? { ok: false, status: body, text: async () => "" } : { ok: true, status: 200, text: async () => body ?? "" };
  });
  await import("@/lib/spell.worker");
}

const send = async (message: object) => {
  await scope.onmessage!({ data: message });
  return scope.postMessage.mock.calls.at(-1)![0] as Reply;
};

const TINY = { "/dict/en.aff": "SET UTF-8\n", "/dict/en.dic": "4\nkitap\nev\nçay\nGüneş\n" };

beforeEach(() => {
  files = { ...TINY };
});
afterEach(() => vi.unstubAllGlobals());

describe("spell worker protocol", () => {
  test("loading fetches the affix and dictionary of the language once, however many windows ask", async () => {
    await boot();
    await Promise.all([send({ id: 1, type: "load", lang: "en" }), send({ id: 2, type: "load", lang: "en" })]);
    expect(fetched.sort()).toEqual(["/dict/en.aff", "/dict/en.dic"]);
    const replies = scope.postMessage.mock.calls.map((c) => c[0] as Reply).sort((a, b) => a.id - b.id);
    expect(replies).toEqual([{ id: 1, ok: true }, { id: 2, ok: true }]);
  });

  test("check returns exactly the words the dictionary rejects, in order, answering the same id", async () => {
    await boot();
    await send({ id: 1, type: "load", lang: "en" });
    const reply = await send({ id: 7, type: "check", words: ["kitap", "kitab", "ev", "evv", "çay", "çya"] });
    expect(reply).toEqual({ id: 7, ok: true, wrong: ["kitab", "evv", "çya"] });
  });

  test("an empty list of words is nothing wrong", async () => {
    await boot();
    await send({ id: 1, type: "load", lang: "en" });
    expect(await send({ id: 2, type: "check", words: [] })).toEqual({ id: 2, ok: true, wrong: [] });
  });

  test("suggest offers near words for a misspelling", async () => {
    await boot();
    await send({ id: 1, type: "load", lang: "en" });
    const reply = await send({ id: 2, type: "suggest", word: "kitab" });
    expect(reply.ok).toBe(true);
    expect(reply.suggestions).toContain("kitap");
  });

  test("added words are correct from then on", async () => {
    await boot();
    await send({ id: 1, type: "load", lang: "en" });
    expect((await send({ id: 2, type: "check", words: ["zorg"] })).wrong).toEqual(["zorg"]);
    expect(await send({ id: 3, type: "add", words: ["zorg", "blip"] })).toEqual({ id: 3, ok: true });
    expect((await send({ id: 4, type: "check", words: ["zorg", "blip", "zorgg"] })).wrong).toEqual(["zorgg"]);
  });

  test("asking before any load is an error reply, not a crash", async () => {
    await boot();
    const reply = await send({ id: 1, type: "check", words: ["a"] });
    expect(reply.ok).toBe(false);
    expect(reply.id).toBe(1);
    expect(reply.error).toContain("not loaded");
  });

  test("a failed download answers ok:false and the next load tries again", async () => {
    files = { "/dict/en.aff": 404, "/dict/en.dic": "1\nev\n" };
    await boot();
    const first = await send({ id: 1, type: "load", lang: "en" });
    expect(first.ok).toBe(false);
    expect(first.error).toContain("404");
    files = { ...TINY };
    expect((await send({ id: 2, type: "load", lang: "en" })).ok).toBe(true);
    expect((await send({ id: 3, type: "check", words: ["ev", "xx"] })).wrong).toEqual(["xx"]);
  });

  test("capitalised dictionary entries (names) are known only with their capital", async () => {
    await boot();
    await send({ id: 1, type: "load", lang: "en" });
    expect((await send({ id: 2, type: "check", words: ["Güneş", "güneş"] })).wrong).toEqual(["güneş"]);
  });
});

describe("the English dictionary shipped in public/dict", () => {
  test("loads and tells right from wrong, with a useful suggestion", async () => {
    const dir = path.resolve(__dirname, "../public/dict");
    files = { "/dict/en.aff": readFileSync(path.join(dir, "en.aff"), "utf8"), "/dict/en.dic": readFileSync(path.join(dir, "en.dic"), "utf8") };
    await boot();
    expect((await send({ id: 1, type: "load", lang: "en" })).ok).toBe(true);
    expect((await send({ id: 2, type: "check", words: ["the", "writing", "teh", "wrtiing"] })).wrong).toEqual(["teh", "wrtiing"]);
    expect((await send({ id: 3, type: "suggest", word: "teh" })).suggestions).toContain("the");
  });

  test("the Turkish dictionary files are present and non-empty (the app fetches them by these names)", () => {
    const dir = path.resolve(__dirname, "../public/dict");
    for (const name of ["tr.aff", "tr.dic", "en.aff", "en.dic"]) expect(readFileSync(path.join(dir, name)).length).toBeGreaterThan(1000);
  });
});
