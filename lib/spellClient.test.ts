import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { fakeStorage, stubWindow } from "@/lib/test-utils/fakeBrowser";

type Message = { id: number; type: string; lang?: string; words?: string[]; word?: string };
type Reply = { id: number; ok: boolean; wrong?: string[]; suggestions?: string[] };

// A stand-in for the spelling worker: records what it is sent and answers
// through `behave`, in the order or timing the test chooses.
const workers: FakeWorker[] = [];
let behave: (message: Message, worker: FakeWorker) => Reply | null = (message) => ({ id: message.id, ok: true });

class FakeWorker {
  sent: Message[] = [];
  terminated = false;
  onmessage: ((event: { data: Reply }) => void) | null = null;
  constructor(public url: URL, public options: object) {
    workers.push(this);
  }
  postMessage(message: Message) {
    this.sent.push(message);
    const reply = behave(message, this);
    if (reply) queueMicrotask(() => this.onmessage?.({ data: reply }));
  }
  reply(data: Reply) {
    this.onmessage?.({ data });
  }
  terminate() {
    this.terminated = true;
  }
}

async function load() {
  vi.resetModules();
  return import("@/lib/spellClient");
}

beforeEach(() => {
  workers.length = 0;
  behave = (message) => ({ id: message.id, ok: true });
  stubWindow(fakeStorage());
  vi.stubGlobal("Worker", FakeWorker);
});
afterEach(() => vi.unstubAllGlobals());

describe("spellChecker", () => {
  test("no window or no Worker support means no checker, so editors skip spell checking", async () => {
    const { spellChecker } = await load();
    vi.stubGlobal("Worker", undefined);
    expect(spellChecker("tr")).toBeNull();
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("window", undefined);
    expect(spellChecker("tr")).toBeNull();
    expect(workers).toHaveLength(0);
  });

  test("one worker per language, shared by every caller; each asked to load its language", async () => {
    const { spellChecker } = await load();
    const tr = spellChecker("tr");
    expect(spellChecker("tr")).toBe(tr);
    const en = spellChecker("en");
    expect(en).not.toBe(tr);
    expect(workers).toHaveLength(2);
    expect(workers.map((w) => w.sent[0])).toMatchObject([{ type: "load", lang: "tr" }, { type: "load", lang: "en" }]);
    expect(workers[0].options).toEqual({ type: "module" });
  });

  test("check sends the words after loading and returns the misspelled ones", async () => {
    behave = (message) => (message.type === "check" ? { id: message.id, ok: true, wrong: (message.words ?? []).filter((w) => w.startsWith("x")) } : { id: message.id, ok: true });
    const { spellChecker } = await load();
    const checker = spellChecker("tr")!;
    expect(await checker.ready).toBe(true);
    expect(await checker.check(["ev", "xyz", "xk"])).toEqual(["xyz", "xk"]);
    expect(workers[0].sent.at(-1)).toMatchObject({ type: "check", words: ["ev", "xyz", "xk"] });
  });

  test("suggestions come back for a word; an empty reply is an empty list", async () => {
    behave = (message) => (message.type === "suggest" ? { id: message.id, ok: true, suggestions: ["kitap", "kitab"] } : { id: message.id, ok: true });
    const { spellChecker } = await load();
    const checker = spellChecker("tr")!;
    expect(await checker.suggest("kitpa")).toEqual(["kitap", "kitab"]);
    behave = (message) => ({ id: message.id, ok: true });
    expect(await checker.suggest("zzz")).toEqual([]);
    expect(await checker.check(["zzz"])).toEqual([]);
  });

  test("replies are matched to their requests even when they arrive out of order", async () => {
    const held: Message[] = [];
    behave = (message) => {
      if (message.type === "load") return { id: message.id, ok: true };
      held.push(message);
      return null;
    };
    const { spellChecker } = await load();
    const checker = spellChecker("tr")!;
    await checker.ready;
    const a = checker.check(["a"]);
    const b = checker.check(["b"]);
    await Promise.resolve();
    await Promise.resolve();
    expect(held).toHaveLength(2);
    expect(new Set(held.map((m) => m.id)).size).toBe(2);
    workers[0].reply({ id: held[1].id, ok: true, wrong: ["b-wrong"] });
    workers[0].reply({ id: held[0].id, ok: true, wrong: ["a-wrong"] });
    expect(await a).toEqual(["a-wrong"]);
    expect(await b).toEqual(["b-wrong"]);
  });

  test("a dictionary that fails to load stops its worker, reports not ready, answers nothing, and is retried later", async () => {
    behave = (message) => ({ id: message.id, ok: false });
    const { spellChecker } = await load();
    const checker = spellChecker("tr")!;
    expect(await checker.ready).toBe(false);
    expect(workers[0].terminated).toBe(true);
    expect(await checker.check(["a"])).toEqual([]);
    expect(await checker.suggest("a")).toEqual([]);
    expect(workers[0].sent.map((m) => m.type)).toEqual(["load"]);
    checker.add(["x"]);
    await checker.ready;
    expect(workers[0].sent.map((m) => m.type)).toEqual(["load"]);
    // Next request builds a fresh worker.
    behave = (message) => ({ id: message.id, ok: true });
    const again = spellChecker("tr")!;
    expect(again).not.toBe(checker);
    expect(workers).toHaveLength(2);
    expect(await again.ready).toBe(true);
  });

  test("add tells the worker about new words once it is ready", async () => {
    const { spellChecker } = await load();
    const checker = spellChecker("tr")!;
    checker.add(["Zorg", "Blip"]);
    await checker.ready;
    await Promise.resolve();
    expect(workers[0].sent.at(-1)).toMatchObject({ type: "add", words: ["Zorg", "Blip"] });
  });
});

describe("the writer's own dictionary", () => {
  const KEY = (lang: string) => `booktion:sozlugum:${lang}`;

  test("starts empty and is kept per language", async () => {
    const { ownWords, addOwnWord } = await load();
    expect(ownWords("tr")).toEqual([]);
    addOwnWord("tr", "Zorg");
    addOwnWord("en", "blip");
    expect(ownWords("tr")).toEqual(["Zorg"]);
    expect(ownWords("en")).toEqual(["blip"]);
  });

  test("adding the same word twice keeps one copy, in first-added order", async () => {
    const { ownWords, addOwnWord } = await load();
    for (const word of ["a1", "b2", "a1", "c3", "b2"]) addOwnWord("tr", word);
    expect(ownWords("tr")).toEqual(["a1", "b2", "c3"]);
  });

  test("only the most recent 5000 words are kept", async () => {
    const storage = fakeStorage({ [KEY("tr")]: JSON.stringify(Array.from({ length: 5000 }, (_, i) => `w${i}`)) });
    stubWindow(storage);
    const { ownWords, addOwnWord } = await load();
    addOwnWord("tr", "yeni");
    const words = ownWords("tr");
    expect(words).toHaveLength(5000);
    expect(words[0]).toBe("w1");
    expect(words.at(-1)).toBe("yeni");
  });

  test("a damaged record reads as empty; blocked storage never throws", async () => {
    stubWindow(fakeStorage({ [KEY("tr")]: "{bad" }));
    const { ownWords, addOwnWord } = await load();
    expect(ownWords("tr")).toEqual([]);
    stubWindow(fakeStorage({}, { failing: true }));
    expect(ownWords("tr")).toEqual([]);
    expect(() => addOwnWord("tr", "x")).not.toThrow();
  });

  test("a new word also reaches the running checker of that language only", async () => {
    const { spellChecker, addOwnWord } = await load();
    const tr = spellChecker("tr")!;
    const en = spellChecker("en")!;
    await Promise.all([tr.ready, en.ready]);
    addOwnWord("tr", "Zorg");
    await Promise.resolve();
    await Promise.resolve();
    expect(workers[0].sent.some((m) => m.type === "add" && m.words?.includes("Zorg"))).toBe(true);
    expect(workers[1].sent.some((m) => m.type === "add")).toBe(false);
  });
});
