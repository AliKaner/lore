import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { KeyKind } from "@/lib/typingSounds";

type Mod = typeof import("@/lib/typingSounds");

const key = (init: Partial<KeyboardEvent> & { key: string }) => init as KeyboardEvent;

describe("keyKind", () => {
  let keyKind: Mod["keyKind"];
  beforeEach(async () => {
    ({ keyKind } = await import("@/lib/typingSounds"));
  });

  test.each<[string, KeyKind | null]>([
    ["a", "char"],
    ["Z", "char"],
    ["ğ", "char"],
    ["İ", "char"],
    ["7", "char"],
    [".", "char"],
    [" ", "space"],
    ["Enter", "enter"],
    ["Backspace", "backspace"],
    ["Delete", "backspace"],
    ["Shift", null],
    ["Tab", null],
    ["Escape", null],
    ["ArrowLeft", null],
    ["F5", null],
    ["Dead", null],
    ["Unidentified", null],
  ])("%j is %s", (name, kind) => {
    expect(keyKind(key({ key: name }))).toBe(kind);
  });

  test("shortcuts (Ctrl, Cmd, Alt) make no typing sound, whatever the key", () => {
    for (const modifier of ["ctrlKey", "metaKey", "altKey"] as const) {
      for (const name of ["a", " ", "Enter", "Backspace"]) {
        expect(keyKind(key({ key: name, [modifier]: true }))).toBeNull();
      }
    }
  });

  test("Shift alone does not silence a character (capitals)", () => {
    expect(keyKind(key({ key: "A", shiftKey: true }))).toBe("char");
  });
});

// A recording AudioContext.
type Started = { offset: number; length: number; rate: number; gain: number };
function setup({ fetchOk = true, suspended = false, noAudio = false } = {}) {
  const started: Started[] = [];
  const oscillators: { type: string; frequency: number[]; stopped: boolean }[] = [];
  const created = { contexts: 0 };
  class FakeAudioContext {
    state = suspended ? "suspended" : "running";
    currentTime = 5;
    destination = {};
    resume = vi.fn(async () => undefined);
    constructor() {
      created.contexts++;
      contexts.push(this);
    }
    decodeAudioData = vi.fn(async () => ({ decoded: true }));
    createBufferSource() {
      const node: Record<string, unknown> = { playbackRate: { value: 1 }, buffer: null, connect: (n: unknown) => n, onended: null };
      let gain = 1;
      return Object.assign(node, {
        connect: (n: { gain?: { value: number } }) => {
          gain = n.gain?.value ?? gain;
          return { connect: () => undefined };
        },
        start: (_at: number, offset: number, length: number) =>
          started.push({ offset, length, rate: (node.playbackRate as { value: number }).value, gain: lastGain.value }),
      });
    }
    createGain() {
      const g = { gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: (n: unknown) => n, disconnect() {} };
      lastGain = g.gain;
      return g;
    }
    createOscillator() {
      const osc = { type: "", frequency: { setValueAtTime: (f: number) => rec.frequency.push(f), exponentialRampToValueAtTime: (f: number) => rec.frequency.push(f) }, connect: (n: unknown) => n, start() {}, stop: () => void (rec.stopped = true) };
      const rec = { type: "", frequency: [] as number[], stopped: false };
      oscillators.push(rec);
      return new Proxy(osc, { set: (t, p, v) => ((p === "type" ? (rec.type = v) : null), Reflect.set(t, p, v)) });
    }
  }
  let lastGain = { value: 1 };
  const contexts: FakeAudioContext[] = [];
  const fetchMock = vi.fn(async (url: string) => ({ url, ok: fetchOk, status: fetchOk ? 200 : 404, arrayBuffer: async () => new ArrayBuffer(8) }));
  vi.stubGlobal("window", noAudio ? {} : { AudioContext: FakeAudioContext });
  vi.stubGlobal("fetch", fetchMock);
  return { started, oscillators, fetchMock, created, contexts };
}

const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
};

async function load() {
  vi.resetModules();
  return (await import("@/lib/typingSounds")) as Mod;
}

describe("playKey", () => {
  beforeEach(() => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test("silent sound, zero or negative volume never even create an audio context", async () => {
    const env = setup();
    const { playKey } = await load();
    playKey("none", "char", 1);
    playKey("daktilo", "char", 0);
    playKey("arcade", "char", -1);
    await flush();
    expect(env.created.contexts).toBe(0);
    expect(env.fetchMock).not.toHaveBeenCalled();
  });

  test("a browser without Web Audio is silent, not an error", async () => {
    setup({ noAudio: true });
    const { playKey } = await load();
    expect(() => playKey("daktilo", "char", 1)).not.toThrow();
    expect(() => playKey("arcade", "char", 1)).not.toThrow();
  });

  test("server side (no window) is silent", async () => {
    vi.stubGlobal("window", undefined);
    const { playKey } = await load();
    expect(() => playKey("daktilo", "char", 1)).not.toThrow();
  });

  test("synth sounds beep at the key's pitch multiplier and fetch nothing", async () => {
    const env = setup();
    const { playKey } = await load();
    const base = 520; // the arcade profile
    for (const [kind, multiplier] of [["char", 1], ["space", 0.72], ["enter", 1.35], ["backspace", 0.58]] as const) {
      playKey("arcade", kind, 0.5);
      const osc = env.oscillators.at(-1)!;
      expect(osc.type).toBe("square");
      expect(osc.frequency[0]).toBeCloseTo(base * multiplier, 6);
      expect(osc.stopped).toBe(true);
    }
    playKey("glitch", "char", 0.5);
    // The glitch slides down to 55% of its pitch.
    const glitch = env.oscillators.at(-1)!;
    expect(glitch.frequency).toHaveLength(2);
    expect(glitch.frequency[1] / glitch.frequency[0]).toBeCloseTo(0.55, 6);
    expect(env.fetchMock).not.toHaveBeenCalled();
  });

  test("a recorded sound loads its file once, however many keys are pressed", async () => {
    const env = setup();
    const { playKey } = await load();
    for (let i = 0; i < 5; i++) playKey("daktilo", "char", 0.6);
    await flush();
    expect(env.fetchMock).toHaveBeenCalledTimes(1);
    expect(env.fetchMock).toHaveBeenCalledWith("/sounds/typing/typewriter.wav");
    expect(env.started).toHaveLength(5);
  });

  test("each play uses a take inside the file, with gain scaled by the volume", async () => {
    const env = setup();
    const { playKey } = await load();
    playKey("mekanik", "char", 1);
    await flush();
    const [play] = env.started;
    expect(play.offset).toBeGreaterThanOrEqual(0);
    expect(play.length).toBeGreaterThan(0.1);
    expect(play.length).toBeLessThan(0.3);
    const quiet = setup();
    const again = await load();
    again.playKey("mekanik", "char", 0.25);
    await flush();
    // A quarter of the volume is a quieter hit (same random state).
    expect(quiet.started[0].gain).toBeLessThan(play.gain);
  });

  test("the same take never plays twice in a row, even when the random pick repeats", async () => {
    const env = setup();
    const { playKey } = await load();
    vi.spyOn(Math, "random").mockReturnValue(0);
    for (let i = 0; i < 6; i++) playKey("yumusak", "char", 0.6);
    await flush();
    expect(env.started).toHaveLength(6);
    for (let i = 1; i < env.started.length; i++) expect(env.started[i].offset).not.toBe(env.started[i - 1].offset);
  });

  test("a sound with a single take for a key can only repeat it", async () => {
    const env = setup();
    const { playKey } = await load();
    playKey("mekanik", "space", 0.6);
    playKey("mekanik", "space", 0.6);
    await flush();
    expect(env.started[0].offset).toBe(env.started[1].offset);
  });

  test("a pencil makes no sound for a space, and loads nothing for it", async () => {
    const env = setup();
    const { playKey } = await load();
    playKey("kalem", "space", 0.6);
    await flush();
    expect(env.started).toHaveLength(0);
    expect(env.fetchMock).not.toHaveBeenCalled();
  });

  test("the typewriter rings its bell on Enter; a mechanical keyboard does not", async () => {
    const env = setup();
    const { playKey } = await load();
    playKey("daktilo", "enter", 0.6);
    await flush();
    expect(env.started).toHaveLength(2);
    const bell = env.started[1];
    expect(bell.rate).toBe(1);
    expect(bell.length).toBeGreaterThan(env.started[0].length);

    const other = setup();
    const again = await load();
    again.playKey("mekanik", "enter", 0.6);
    await flush();
    expect(other.started).toHaveLength(1);
  });

  test("playback rate stays within the pack's pitch drift", async () => {
    const env = setup();
    const { playKey } = await load();
    const drawn = [0, 1, 0.5, 0.25, 0.75];
    for (const r of drawn) {
      vi.spyOn(Math, "random").mockReturnValue(r);
      playKey("kalem", "char", 0.6);
    }
    await flush();
    for (const play of env.started) {
      expect(play.rate).toBeGreaterThanOrEqual(0.94 - 1e-9);
      expect(play.rate).toBeLessThanOrEqual(1.06 + 1e-9);
    }
  });

  test("a failed download is silent and tried again on the next key", async () => {
    const env = setup({ fetchOk: false });
    const { playKey } = await load();
    playKey("daktilo", "char", 0.6);
    await flush();
    playKey("daktilo", "char", 0.6);
    await flush();
    expect(env.started).toHaveLength(0);
    expect(env.fetchMock).toHaveBeenCalledTimes(2);
  });

  test("a sound that arrives more than 250ms late is dropped", async () => {
    const env = setup();
    const { playKey } = await load();
    const now = vi.spyOn(performance, "now");
    now.mockReturnValue(1000);
    playKey("daktilo", "char", 0.6);
    now.mockReturnValue(1251);
    await flush();
    expect(env.started).toHaveLength(0);
    now.mockReturnValue(2000);
    playKey("daktilo", "char", 0.6);
    now.mockReturnValue(2250);
    await flush();
    expect(env.started).toHaveLength(1);
  });

  test("a suspended context (autoplay policy) is resumed by the key press", async () => {
    const env = setup({ suspended: true });
    const { playKey } = await load();
    playKey("arcade", "char", 0.6);
    expect(env.contexts[0].resume).toHaveBeenCalled();
  });

  test("one audio context is shared by all keys", async () => {
    const env = setup();
    const { playKey } = await load();
    playKey("arcade", "char", 0.6);
    playKey("piyano", "char", 0.6);
    playKey("daktilo", "char", 0.6);
    await flush();
    expect(env.created.contexts).toBe(1);
  });
});

describe("preloadSound", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test("fetches a recorded sound's file ahead of the first key; silence and synths need none", async () => {
    const env = setup();
    const { preloadSound } = await load();
    preloadSound("none");
    preloadSound("arcade");
    preloadSound("piyano");
    preloadSound("glitch");
    await flush();
    expect(env.fetchMock).not.toHaveBeenCalled();
    preloadSound("kalem");
    await flush();
    expect(env.fetchMock).toHaveBeenCalledWith("/sounds/typing/pencil.wav");
  });
});

describe("recorded packs match the files shipped in public/", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const recorded = ["daktilo", "mekanik", "tiklama", "yumusak", "kalem"] as const;
  const kinds: KeyKind[] = ["char", "space", "enter", "backspace"];

  // Duration of a PCM wav file, from its header.
  function wavSeconds(bytes: Buffer) {
    const byteRate = bytes.readUInt32LE(28);
    let at = 12;
    while (at < bytes.length) {
      const id = bytes.toString("ascii", at, at + 4);
      const size = bytes.readUInt32LE(at + 4);
      if (id === "data") return Math.min(size, bytes.length - at - 8) / byteRate;
      at += 8 + size + (size % 2);
    }
    throw new Error("no data chunk");
  }

  test.each(recorded)("%s: its file exists and every take lies inside the recording", async (sound) => {
    const { readFileSync } = await import("node:fs");
    const path = await import("node:path");
    const env = setup();
    const { playKey } = await load();
    // Sweep the random pick across every take of every key.
    for (const kind of kinds) {
      for (let r = 0; r < 1; r += 1 / 16) {
        vi.spyOn(Math, "random").mockReturnValue(r);
        playKey(sound, kind, 0.6);
        await flush();
      }
    }
    expect(env.fetchMock).toHaveBeenCalledTimes(1);
    const url = env.fetchMock.mock.calls[0][0] as string;
    const file = readFileSync(path.resolve(__dirname, "../public", url.slice(1)));
    const seconds = wavSeconds(file);
    expect(env.started.length).toBeGreaterThan(0);
    for (const play of env.started) {
      expect(play.offset).toBeGreaterThanOrEqual(0);
      expect(play.offset + play.length).toBeLessThanOrEqual(seconds + 0.002);
    }
  });
});
