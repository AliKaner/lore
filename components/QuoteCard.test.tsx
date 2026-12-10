import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createRef } from "react";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import QuoteCard, { QUOTE_CARD_MAX, QuoteCardDialog } from "@/components/QuoteCard";
import { fake } from "@/components/testing/convex";
import { renderApp as renderIn } from "@/components/testing/render";

// The assertions read English, the way the e2e tests do.
const renderApp = (ui: Parameters<typeof renderIn>[0]) => renderIn(ui, { locale: "en" });

const chapterId = "c1" as Id<"chapters">;
const QUOTE = "Rüzgâr alsın sözlerimi.";

function setShare(share: ((data: ShareData) => Promise<void>) | undefined) {
  Object.defineProperty(navigator, "share", { configurable: true, writable: true, value: share });
}

beforeEach(() => {
  fake.setAuth({ isAuthenticated: true });
  fake.handle(api.quotes.share, () => "q1");
  fake.handle(api.social.recordShare, () => null);
});
afterEach(() => {
  setShare(undefined);
  vi.restoreAllMocks();
});

const dialog = (props: Partial<Parameters<typeof QuoteCardDialog>[0]> = {}) => (
  <QuoteCardDialog quote={QUOTE} title="Yola çıkarken" chapterId={chapterId} shareable onClose={() => undefined} {...props} />
);

describe("the quote card dialog", () => {
  test("shows the picked words and the chapter's title on the card", () => {
    renderApp(dialog());
    const card = screen.getByRole("dialog", { name: "Quote card" });
    expect(within(card).getByText(`“${QUOTE}”`)).toBeInTheDocument();
    expect(within(card).getByText("Yola çıkarken")).toBeInTheDocument();
  });

  test("copying still puts the words and their source on the clipboard", async () => {
    const { user } = renderApp(dialog());
    const write = vi.spyOn(navigator.clipboard, "writeText");
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(write).toHaveBeenCalledWith(`“${QUOTE}”\n— Yola çıkarken`);
    expect(await screen.findByText("Quote card copied to clipboard.")).toBeInTheDocument();
  });

  test("Close calls onClose", async () => {
    const onClose = vi.fn();
    const { user } = renderApp(dialog({ onClose }));
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });

  test("a signed-in reader of an open writing can share: the quote is made public and its address is shared", async () => {
    const share = vi.fn(async () => undefined);
    setShare(share);
    const { user } = renderApp(dialog());
    await user.click(screen.getByRole("button", { name: /Share/ }));
    expect(fake.called(api.quotes.share)).toEqual([{ name: "quotes:share", args: { chapterId, quote: QUOTE } }]);
    expect(share).toHaveBeenCalledWith({ title: `“${QUOTE}” — Yola çıkarken`, url: "https://booktions.com/quote/q1" });
  });

  test("nothing is made public until the reader asks to share", () => {
    renderApp(dialog());
    expect(fake.called(api.quotes.share)).toEqual([]);
  });

  test("without a share sheet the menu opens above the button with the permalink in each link", async () => {
    const { user } = renderApp(dialog());
    await user.click(screen.getByRole("button", { name: /Share/ }));
    const menu = await screen.findByRole("list", { name: "Share options" });
    expect(menu.className).toContain("bottom-10");
    const whatsapp = within(menu).getByRole("link", { name: "WhatsApp" });
    expect(decodeURIComponent(whatsapp.getAttribute("href")!)).toContain("https://booktions.com/quote/q1");
    await user.click(within(menu).getByRole("button", { name: "Copy link" }));
    expect(await screen.findByText("Link copied.")).toBeInTheDocument();
  });

  test("a very long quote is cut in the shared message", async () => {
    const share = vi.fn(async () => undefined);
    setShare(share);
    const { user } = renderApp(dialog({ quote: "kelime ".repeat(60) }));
    await user.click(screen.getByRole("button", { name: /Share/ }));
    const [{ title }] = share.mock.calls[0] as unknown as [{ title: string }];
    expect(title.length).toBeLessThan(260);
    expect(title).toContain("…");
  });

  test("if the server refuses, the reason is shown and nothing is shared", async () => {
    fake.handle(api.quotes.share, () => Promise.reject(new Error("Bu alıntı bölümde bulunamadı.")));
    const share = vi.fn(async () => undefined);
    setShare(share);
    const { user } = renderApp(dialog());
    await user.click(screen.getByRole("button", { name: /Share/ }));
    expect(await screen.findByText("This passage wasn't found in the chapter.")).toBeInTheDocument();
    expect(share).not.toHaveBeenCalled();
  });

  test("there is no share button for a signed-out reader, or for a chapter that may not be public", () => {
    fake.setAuth({ isAuthenticated: false });
    const { unmount } = renderApp(dialog());
    expect(screen.queryByRole("button", { name: /Share/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
    unmount();

    fake.setAuth({ isAuthenticated: true });
    renderApp(dialog({ shareable: false }));
    expect(screen.queryByRole("button", { name: /Share/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy" })).toBeInTheDocument();
  });
});

describe("the quote card button", () => {
  function reader(text = `Bir bavul. ${QUOTE}  Yolda.`) {
    const container = createRef<HTMLElement>();
    const view = renderApp(
      <>
        <article ref={container} data-testid="text">
          <p>{text}</p>
        </article>
        <p data-testid="outside">Dışarıdaki yazı.</p>
        <QuoteCard container={container} title="Yola çıkarken" chapterId={chapterId} shareable />
      </>,
    );
    return view;
  }
  // A click that leaves the selection alone, as a toolbar button does.
  const openCard = () => fireEvent.click(screen.getByRole("button", { name: /Quote card/ }));
  function select(testId: string) {
    const selection = window.getSelection()!;
    selection.removeAllRanges();
    selection.selectAllChildren(screen.getByTestId(testId));
  }

  test("asks to pick a passage first when nothing in the text is selected", async () => {
    const { user } = reader();
    await user.click(screen.getByRole("button", { name: /Quote card/ }));
    expect(await screen.findByText("Select a passage from the text first.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("makes a card of the selection with its whitespace collapsed", () => {
    reader();
    select("text");
    openCard();
    expect(within(screen.getByRole("dialog")).getByText(`“Bir bavul. ${QUOTE} Yolda.”`)).toBeInTheDocument();
  });

  test("ignores a selection from outside the text", () => {
    reader();
    select("outside");
    openCard();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  test("holds at most the card's limit of characters", () => {
    reader("a".repeat(QUOTE_CARD_MAX + 100));
    select("text");
    openCard();
    expect(within(screen.getByRole("dialog")).getByText(`“${"a".repeat(QUOTE_CARD_MAX)}”`)).toBeInTheDocument();
  });

  test("the card it opens can be shared", async () => {
    const share = vi.fn(async () => undefined);
    setShare(share);
    const { user } = reader();
    select("text");
    openCard();
    await user.click(screen.getByRole("button", { name: /Share/ }));
    await waitFor(() => expect(share).toHaveBeenCalled());
    expect(fake.called(api.quotes.share)[0].args).toEqual({ chapterId, quote: `Bir bavul. ${QUOTE} Yolda.` });
  });
});
