import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import ShareButton from "@/components/ShareButton";
import { fake } from "@/components/testing/convex";
import { renderApp as renderIn } from "@/components/testing/render";

// The assertions read English, the way the e2e tests do.
const renderApp = (ui: Parameters<typeof renderIn>[0]) => renderIn(ui, { locale: "en" });

const URL_OF_BOOK = "https://booktions.com/book/b1";

function setShare(share: ((data: ShareData) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, "share", { configurable: true, writable: true, value: share });
}

beforeEach(() => {
  fake.handle(api.social.recordShare, () => null);
});
afterEach(() => {
  setShare(undefined);
  vi.restoreAllMocks();
});

const book = (props: Partial<Parameters<typeof ShareButton>[0]> = {}) => (
  <ShareButton targetType="book" targetId="b1" shareCount={0} path="/book/b1" title="Rüzgârın Ezgisi" {...props} />
);

describe("ShareButton with the device's share sheet", () => {
  test("opens it with the title and the canonical address, never the page's current URL", async () => {
    const share = vi.fn(async () => undefined);
    setShare(share);
    window.history.pushState({}, "", "/book/b1?utm_source=newsletter#frag");
    const { user } = renderApp(book());
    await user.click(screen.getByRole("button", { name: /Share/ }));
    expect(share).toHaveBeenCalledWith({ title: "Rüzgârın Ezgisi", url: URL_OF_BOOK });
    // The menu of networks is the fallback, not shown when the sheet opened.
    expect(screen.queryByRole("list", { name: "Share options" })).not.toBeInTheDocument();
  });

  test("a writing's share is counted once it happened", async () => {
    setShare(async () => undefined);
    const { user } = renderApp(book());
    await user.click(screen.getByRole("button", { name: /Share/ }));
    await waitFor(() => expect(fake.called(api.social.recordShare)).toEqual([{ name: "social:recordShare", args: { targetType: "book", targetId: "b1" } }]));
  });

  test("closing the sheet is not a failure: no menu, no count", async () => {
    setShare(async () => {
      throw new DOMException("cancelled", "AbortError");
    });
    const { user } = renderApp(book());
    await user.click(screen.getByRole("button", { name: /Share/ }));
    expect(screen.queryByRole("list", { name: "Share options" })).not.toBeInTheDocument();
    expect(fake.called(api.social.recordShare)).toEqual([]);
  });

  test("if the sheet fails for another reason the menu of networks opens instead", async () => {
    setShare(async () => {
      throw new DOMException("not allowed", "NotAllowedError");
    });
    const { user } = renderApp(book());
    await user.click(screen.getByRole("button", { name: /Share/ }));
    expect(await screen.findByRole("list", { name: "Share options" })).toBeInTheDocument();
  });
});

describe("ShareButton without a share sheet", () => {
  test("opens a menu: copy link, X, WhatsApp, Telegram, Facebook, e-mail", async () => {
    const { user } = renderApp(book());
    const trigger = screen.getByRole("button", { name: /Share/ });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await user.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("list", { name: "Share options" });
    expect(within(menu).getByRole("button", { name: "Copy link" })).toBeInTheDocument();
    const links = within(menu).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["X", "WhatsApp", "Telegram", "Facebook", "Email"]);
  });

  test("each network opens in a new tab with the canonical address and the title, no tracking added", async () => {
    const { user } = renderApp(book());
    await user.click(screen.getByRole("button", { name: /Share/ }));
    const x = screen.getByRole("link", { name: "X" });
    expect(x).toHaveAttribute("href", `https://x.com/intent/post?text=${encodeURIComponent("Rüzgârın Ezgisi")}&url=${encodeURIComponent(URL_OF_BOOK)}`);
    for (const name of ["X", "WhatsApp", "Telegram", "Facebook"]) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expect(decodeURIComponent(link.getAttribute("href")!)).toContain(URL_OF_BOOK);
      expect(link.getAttribute("href")).not.toMatch(/utm_/u);
    }
    expect(screen.getByRole("link", { name: "Email" }).getAttribute("href")).toMatch(/^mailto:\?subject=/u);
  });

  test("copy link puts the canonical address on the clipboard, says so, counts the share and closes", async () => {
    const { user } = renderApp(book());
    const write = vi.spyOn(navigator.clipboard, "writeText");
    await user.click(screen.getByRole("button", { name: /Share/ }));
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(write).toHaveBeenCalledWith(URL_OF_BOOK);
    expect(await screen.findByText("Link copied.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Share options" })).not.toBeInTheDocument();
    expect(fake.called(api.social.recordShare)).toHaveLength(1);
  });

  test("when the clipboard refuses, the reader is told", async () => {
    const { user } = renderApp(book());
    vi.spyOn(navigator.clipboard, "writeText").mockRejectedValue(new Error("denied"));
    await user.click(screen.getByRole("button", { name: /Share/ }));
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await screen.findByText("Couldn't copy the link.")).toBeInTheDocument();
    expect(fake.called(api.social.recordShare)).toEqual([]);
  });

  test("Escape closes the menu and gives the focus back to the button", async () => {
    const { user } = renderApp(book());
    const trigger = screen.getByRole("button", { name: /Share/ });
    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("list", { name: "Share options" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  test("clicking away closes it", async () => {
    const { user } = renderApp(book());
    await user.click(screen.getByRole("button", { name: /Share/ }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("list", { name: "Share options" })).not.toBeInTheDocument();
  });
});

describe("ShareButton labels and targets", () => {
  test("shows how many times it was shared", () => {
    renderApp(book({ shareCount: 12 }));
    expect(screen.getByRole("button", { name: "Share (12)" })).toBeInTheDocument();
  });

  test("a failure to count a share never gets in the way of sharing", async () => {
    fake.handle(api.social.recordShare, () => Promise.reject(new Error("Giriş yapmalısın.")));
    const share = vi.fn(async () => undefined);
    setShare(share);
    const { user } = renderApp(book());
    await user.click(screen.getByRole("button", { name: /Share/ }));
    expect(share).toHaveBeenCalled();
    expect(screen.queryByText(/sign in/iu)).not.toBeInTheDocument();
  });

  test("a writer, a list and a quote are shared but not counted (only writings and chapters are)", async () => {
    setShare(async () => undefined);
    for (const [targetType, path] of [["profile", "/profile/u1"], ["list", "/lists/l1"], ["quote", "/quote/q1"]] as const) {
      const share = vi.fn(async () => undefined);
      setShare(share);
      const { user, unmount } = renderApp(book({ targetType, targetId: "x1", path }));
      await user.click(screen.getByRole("button", { name: /Share/ }));
      expect(share).toHaveBeenCalledWith({ title: "Rüzgârın Ezgisi", url: `https://booktions.com${path}` });
      unmount();
    }
    expect(fake.called(api.social.recordShare)).toEqual([]);
  });

  test("a chapter is counted as a chapter", async () => {
    setShare(async () => undefined);
    const { user } = renderApp(book({ targetType: "chapter", targetId: "c1", path: "/book/b1/chapter/c1" }));
    await user.click(screen.getByRole("button", { name: /Share/ }));
    await waitFor(() => expect(fake.called(api.social.recordShare)[0]?.args).toEqual({ targetType: "chapter", targetId: "c1" }));
  });
});

describe("ShareButton for a page that has no address until it is shared", () => {
  test("makes the page when asked, then shares its address; the next share reuses it", async () => {
    const share = vi.fn(async () => undefined);
    setShare(share);
    const make = vi.fn(async () => "/quote/q9");
    const { user } = renderApp(book({ targetType: "quote", targetId: "c1", path: make, title: "“Bir cümle” — Yol" }));
    await user.click(screen.getByRole("button", { name: /Share/ }));
    expect(make).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledWith({ title: "“Bir cümle” — Yol", url: "https://booktions.com/quote/q9" });
    await user.click(screen.getByRole("button", { name: /Share/ }));
    expect(make).toHaveBeenCalledTimes(1);
    expect(share).toHaveBeenCalledTimes(2);
  });

  test("without a share sheet the menu opens on that address", async () => {
    const { user } = renderApp(book({ targetType: "quote", targetId: "c1", path: async () => "/quote/q9" }));
    await user.click(screen.getByRole("button", { name: /Share/ }));
    const telegram = await screen.findByRole("link", { name: "Telegram" });
    expect(decodeURIComponent(telegram.getAttribute("href")!)).toContain("https://booktions.com/quote/q9");
  });

  test("if making the page fails the reason is shown and nothing opens", async () => {
    const share = vi.fn(async () => undefined);
    setShare(share);
    const { user } = renderApp(book({ targetType: "quote", targetId: "c1", path: async () => Promise.reject(new Error("Bu yazıdan alıntı paylaşılamaz.")) }));
    await user.click(screen.getByRole("button", { name: /Share/ }));
    expect(await screen.findByText("Quotes from this writing can't be shared.")).toBeInTheDocument();
    expect(share).not.toHaveBeenCalled();
    expect(screen.queryByRole("list", { name: "Share options" })).not.toBeInTheDocument();
  });
});
