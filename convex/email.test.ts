/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { setupTest, type TestT } from "./testUtils.test";

const modules = import.meta.glob("./**/*.ts");
const PEPPER = "p".repeat(48);

function env(values: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(values)) vi.stubEnv(name, value);
}

beforeEach(() => {
  env({
    EMAIL_TOKEN_PEPPER: PEPPER,
    SITE_URL: "https://booktions.test",
    EMAIL_PROVIDER: undefined,
    RESEND_API_KEY: undefined,
    EMAIL_FROM: undefined,
    EMAIL_DAILY_CAP: undefined,
    EMAIL_DEV_OUTBOX: undefined,
    EMAIL_SUPPORT: undefined,
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const notice = { template: "password-changed" as const, vars: { username: "ada" } };

describe("the dev outbox", () => {
  test("with no provider key a mail is written to the outbox, not sent", async () => {
    const { t } = setupTest(modules);
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const result = await t.action(internal.email.send, { to: "  Ada@Example.COM ", locale: "en", ...notice });
    expect(result).toEqual({ ok: true });
    expect(fetchSpy).not.toHaveBeenCalled();
    const rows = await t.query(internal.email.outbox, { to: "ada@example.com" });
    expect(rows).toHaveLength(1);
    expect(rows[0].template).toBe("password-changed");
    expect(rows[0].subject).toBe("Booktions: your password was changed");
    expect(rows[0].body).toContain("Hello ada,");
  });

  test("an address that is not one is refused, and nothing is written", async () => {
    const { t } = setupTest(modules);
    expect(await t.action(internal.email.send, { to: "not an address", locale: "en", ...notice })).toEqual({ ok: false, reason: "invalid_address" });
    expect(await t.action(internal.email.send, { to: "a@b.co\nBcc: x@y.zz", locale: "en", ...notice })).toEqual({ ok: false, reason: "invalid_address" });
    expect(await t.run((ctx) => ctx.db.query("emailOutbox").collect())).toHaveLength(0);
  });

  test("without a pepper nothing is sent", async () => {
    const { t } = setupTest(modules);
    env({ EMAIL_TOKEN_PEPPER: undefined });
    expect(await t.action(internal.email.send, { to: "ada@example.com", locale: "en", ...notice })).toEqual({ ok: false, reason: "not_configured" });
  });

  test("the outbox keeps the newest 200 mails", async () => {
    const { t } = setupTest(modules);
    await t.run(async (ctx) => {
      for (let i = 0; i < 210; i++) {
        await ctx.db.insert("emailOutbox", { to: "old@example.com", template: "password-changed", subject: `s${i}`, body: "b", createdAt: i });
      }
    });
    await t.mutation(internal.email.writeOutbox, { to: "new@example.com", template: "password-changed", subject: "fresh", body: "b" });
    const rows = await t.run((ctx) => ctx.db.query("emailOutbox").collect());
    expect(rows).toHaveLength(200);
    expect(rows.some((row) => row.subject === "fresh")).toBe(true);
    expect(rows.some((row) => row.subject === "s0")).toBe(false);
  });
});

describe("the dev outbox query is off unless it is switched on", () => {
  test("off by default: a public caller learns nothing, even about an address that has mail", async () => {
    const { t } = setupTest(modules);
    await t.action(internal.email.send, { to: "ada@example.com", locale: "en", ...notice });
    expect(await t.query(api.email.devOutbox, { to: "ada@example.com" })).toBeNull();
  });

  test("EMAIL_DEV_OUTBOX other than 1 is still off", async () => {
    const { t } = setupTest(modules);
    await t.action(internal.email.send, { to: "ada@example.com", locale: "en", ...notice });
    for (const value of ["", "0", "true", "yes", "2"]) {
      env({ EMAIL_DEV_OUTBOX: value });
      expect(await t.query(api.email.devOutbox, { to: "ada@example.com" }), value).toBeNull();
    }
  });

  test("EMAIL_DEV_OUTBOX=1 shows the mail of the address asked for, and no one else's", async () => {
    const { t } = setupTest(modules);
    await t.action(internal.email.send, { to: "ada@example.com", locale: "en", ...notice });
    await t.action(internal.email.send, { to: "bob@example.com", locale: "en", ...notice });
    env({ EMAIL_DEV_OUTBOX: "1" });
    const rows = await t.query(api.email.devOutbox, { to: "Ada@Example.com" });
    expect(rows).toHaveLength(1);
    expect(rows![0].body).toContain("Hello ada,");
    expect(await t.query(api.email.devOutbox, { to: "nobody@example.com" })).toEqual([]);
  });

  test("a deployment that sends for real never exposes it, flag or not", async () => {
    const { t } = setupTest(modules);
    env({ EMAIL_DEV_OUTBOX: "1", RESEND_API_KEY: "re_secret" });
    expect(await t.query(api.email.devOutbox, { to: "ada@example.com" })).toBeNull();
  });
});

describe("limits", () => {
  test("one address gets at most six mails an hour", async () => {
    const { t } = setupTest(modules);
    const results = [];
    for (let i = 0; i < 8; i++) results.push(await t.action(internal.email.send, { to: "ada@example.com", locale: "en", ...notice }));
    expect(results.filter((r) => r.ok)).toHaveLength(6);
    expect(results[6]).toEqual({ ok: false, reason: "rate_limited" });
    // Another address is not affected.
    expect(await t.action(internal.email.send, { to: "bob@example.com", locale: "en", ...notice })).toEqual({ ok: true });
  });

  test("the whole deployment sends at most EMAIL_DAILY_CAP a day", async () => {
    const { t } = setupTest(modules);
    env({ EMAIL_DAILY_CAP: "3" });
    const results = [];
    for (let i = 0; i < 5; i++) results.push(await t.action(internal.email.send, { to: `u${i}@example.com`, locale: "en", ...notice }));
    expect(results.map((r) => r.ok)).toEqual([true, true, true, false, false]);
    expect(results[3]).toEqual({ ok: false, reason: "rate_limited" });
  });

  test("a refused mail does not spend the other limit", async () => {
    const { t } = setupTest(modules);
    env({ EMAIL_DAILY_CAP: "100" });
    for (let i = 0; i < 6; i++) await t.action(internal.email.send, { to: "ada@example.com", locale: "en", ...notice });
    // Refused by the address limit; the daily budget must not be charged for it.
    await t.action(internal.email.send, { to: "ada@example.com", locale: "en", ...notice });
    env({ EMAIL_DAILY_CAP: "7" });
    expect(await t.action(internal.email.send, { to: "bob@example.com", locale: "en", ...notice })).toEqual({ ok: true });
  });
});

describe("the language of a mail", () => {
  async function twoUsers(t: TestT) {
    return await t.run(async (ctx) => ({
      english: await ctx.db.insert("users", { xp: 0, level: 1, locale: "en" }),
      turkish: await ctx.db.insert("users", { xp: 0, level: 1, locale: "tr" }),
      unset: await ctx.db.insert("users", { xp: 0, level: 1 }),
    }));
  }
  const subjectOf = async (t: TestT, to: string) => (await t.query(internal.email.outbox, { to }))[0].subject;

  test("an explicit language beats the account's", async () => {
    const { t } = setupTest(modules);
    const { turkish } = await twoUsers(t);
    await t.action(internal.email.send, { to: "a@example.com", locale: "en", userId: turkish, ...notice });
    expect(await subjectOf(t, "a@example.com")).toBe("Booktions: your password was changed");
  });

  test("then the language the account holder chose", async () => {
    const { t } = setupTest(modules);
    const { english, turkish } = await twoUsers(t);
    await t.action(internal.email.send, { to: "a@example.com", userId: english, requesterId: turkish, ...notice });
    expect(await subjectOf(t, "a@example.com")).toBe("Booktions: your password was changed");
  });

  test("then the language of the person who asked", async () => {
    const { t } = setupTest(modules);
    const { english, unset } = await twoUsers(t);
    await t.action(internal.email.send, { to: "a@example.com", userId: unset, requesterId: english, ...notice });
    expect(await subjectOf(t, "a@example.com")).toBe("Booktions: your password was changed");
  });

  test("and Turkish when nobody chose", async () => {
    const { t } = setupTest(modules);
    const { unset } = await twoUsers(t);
    await t.action(internal.email.send, { to: "a@example.com", userId: unset, ...notice });
    expect(await subjectOf(t, "a@example.com")).toBe("Booktions: şifren değişti");
  });
});

describe("Resend", () => {
  const resend = { RESEND_API_KEY: "re_live_secret_key", EMAIL_FROM: "Booktions <no-reply@booktions.test>" };

  function reply(...statuses: (number | Error)[]) {
    const queue = [...statuses];
    return vi.fn(async (_url: string, _init: RequestInit) => {
      const next = queue.shift() ?? 200;
      if (next instanceof Error) throw next;
      return new Response(next >= 400 ? '{"message":"nope"}' : '{"id":"1"}', { status: next });
    });
  }

  test("is the default whenever a key is set, and posts the mail to its API", async () => {
    const { t } = setupTest(modules);
    env(resend);
    const fetchSpy = reply(200);
    vi.stubGlobal("fetch", fetchSpy);
    expect(await t.action(internal.email.send, { to: "Ada@Example.com", locale: "en", ...notice })).toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer re_live_secret_key");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(init.signal).toBeInstanceOf(AbortSignal);
    const body = JSON.parse(init.body as string);
    expect(body.from).toBe("Booktions <no-reply@booktions.test>");
    expect(body.to).toEqual(["ada@example.com"]);
    expect(body.subject).toBe("Booktions: your password was changed");
    expect(body.text).toContain("Hello ada,");
    expect(body.html).toContain("<table");
    // Nothing is left in the outbox.
    expect(await t.run((ctx) => ctx.db.query("emailOutbox").collect())).toHaveLength(0);
  });

  test("EMAIL_PROVIDER=outbox keeps writing to the outbox even with a key", async () => {
    const { t } = setupTest(modules);
    env({ ...resend, EMAIL_PROVIDER: "outbox" });
    const fetchSpy = reply(200);
    vi.stubGlobal("fetch", fetchSpy);
    await t.action(internal.email.send, { to: "ada@example.com", locale: "en", ...notice });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(await t.query(internal.email.outbox, { to: "ada@example.com" })).toHaveLength(1);
  });

  test("a 5xx is tried once more with the same idempotency key, and a second failure is transient", async () => {
    const { t } = setupTest(modules);
    env(resend);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchSpy = reply(503, 200);
    vi.stubGlobal("fetch", fetchSpy);
    expect(await t.action(internal.email.send, { to: "ada@example.com", locale: "en", ...notice })).toEqual({ ok: true });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const keys = fetchSpy.mock.calls.map(([, init]) => (init.headers as Record<string, string>)["Idempotency-Key"]);
    expect(keys[0]).toBeTruthy();
    expect(keys[0]).toBe(keys[1]);

    const failing = reply(500, 429);
    vi.stubGlobal("fetch", failing);
    expect(await t.action(internal.email.send, { to: "bob@example.com", locale: "en", ...notice })).toEqual({ ok: false, reason: "transient" });
    expect(failing).toHaveBeenCalledTimes(2);
  });

  test("a refusal that will not pass (bad address, bad key) is permanent and is not retried", async () => {
    const { t } = setupTest(modules);
    env(resend);
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const status of [401, 403, 422]) {
      const fetchSpy = reply(status);
      vi.stubGlobal("fetch", fetchSpy);
      expect(await t.action(internal.email.send, { to: `u${status}@example.com`, locale: "en", ...notice }), String(status)).toEqual({ ok: false, reason: "permanent" });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    }
  });

  test("a network failure is transient", async () => {
    const { t } = setupTest(modules);
    env(resend);
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", reply(new TypeError("fetch failed"), new TypeError("fetch failed")));
    expect(await t.action(internal.email.send, { to: "ada@example.com", locale: "en", ...notice })).toEqual({ ok: false, reason: "transient" });
  });

  test("a request that hangs is aborted by its timeout", async () => {
    const { t } = setupTest(modules);
    env(resend);
    vi.spyOn(console, "error").mockImplementation(() => {});
    const timers = vi.spyOn(globalThis, "setTimeout");
    const hang = vi.fn((_url: string, init: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
      });
    });
    vi.stubGlobal("fetch", hang);
    // Run the abort timers at once instead of waiting for them.
    timers.mockImplementation(((handler: TimerHandler) => {
      queueMicrotask(() => (handler as () => void)());
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }) as unknown as typeof setTimeout);
    expect(await t.action(internal.email.send, { to: "ada@example.com", locale: "en", ...notice })).toEqual({ ok: false, reason: "transient" });
    expect(hang).toHaveBeenCalledTimes(2);
  });

  test("a key without a sender is not configured, and says so without calling out", async () => {
    const { t } = setupTest(modules);
    env({ RESEND_API_KEY: "re_live_secret_key" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchSpy = reply(200);
    vi.stubGlobal("fetch", fetchSpy);
    expect(await t.action(internal.email.send, { to: "ada@example.com", locale: "en", ...notice })).toEqual({ ok: false, reason: "not_configured" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  test("the log never holds the key, the address or the mail", async () => {
    const { t } = setupTest(modules);
    env(resend);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubGlobal("fetch", reply(422, 503, 503));
    await t.action(internal.email.send, { to: "secret.person@example.com", locale: "en", ...notice });
    await t.action(internal.email.send, { to: "secret.person2@example.com", locale: "en", ...notice });
    const text = JSON.stringify(logged.mock.calls);
    expect(text).not.toContain("re_live_secret_key");
    expect(text).not.toContain("secret.person");
    expect(text).not.toContain("Hello ada");
    expect(logged).toHaveBeenCalled();
  });
});
