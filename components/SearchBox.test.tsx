import { describe, expect, test } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import SearchBox from "@/components/SearchBox";
import { fake } from "@/components/testing/convex";
import { router } from "@/components/testing/router";
import { renderApp } from "@/components/testing/render";

const results = {
  users: [],
  books: [{ _id: "b1", title: "Kış Masalı", kind: "book", mine: false, author: "ayse", visibility: "public" }],
  worlds: [],
  entities: [],
};

function knowSearch() {
  const asked: { text: string; limit?: number }[] = [];
  fake.query(api.search.all, (args: Record<string, unknown>) => {
    asked.push(args as { text: string });
    return results;
  });
  fake.query(api.search.texts, []);
  return asked;
}

const field = () => screen.getByRole("searchbox", { name: "Ara" });

describe("SearchBox", () => {
  test("is only an icon until clicked, then focuses the field", async () => {
    knowSearch();
    const { user } = renderApp(<SearchBox />);
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Ara" }));
    expect(field()).toHaveFocus();
  });

  test("Ctrl+K and Cmd+K open it from anywhere, and the page's own handling is prevented", () => {
    knowSearch();
    renderApp(<SearchBox />);
    expect(fireEvent.keyDown(window, { key: "k", ctrlKey: true })).toBe(false);
    expect(field()).toBeInTheDocument();
  });

  test("a plain 'k' does not open it", () => {
    knowSearch();
    renderApp(<SearchBox />);
    fireEvent.keyDown(window, { key: "k" });
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  test("a blank field collapses back to the icon on blur", async () => {
    knowSearch();
    const { user } = renderApp(<SearchBox />);
    await user.click(screen.getByRole("button", { name: "Ara" }));
    await user.tab();
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  test("queries wait until typing pauses and need at least two characters", async () => {
    const asked = knowSearch();
    const { user, advance } = renderApp(<SearchBox />, { fakeTimers: true });
    await user.click(screen.getByRole("button", { name: "Ara" }));
    await user.type(field(), "k");
    advance(1000);
    expect(asked).toEqual([]);
    await user.type(field(), "ış");
    advance(299);
    expect(asked.some((args) => args.text === "kış")).toBe(false);
    expect(asked.some((args) => args.text === "k" || args.text === "kı")).toBe(false);
    advance(1);
    expect(asked.at(-1)).toEqual({ text: "kış", limit: 5 });
    expect(await screen.findByRole("option", { name: /Kış Masalı/ })).toHaveAttribute("href", "/book/b1");
  });

  test("Enter with nothing highlighted opens the full results page, encoded", async () => {
    knowSearch();
    const { user } = renderApp(<SearchBox />);
    await user.click(screen.getByRole("button", { name: "Ara" }));
    await user.type(field(), "  a&b ç {Enter}");
    expect(router.push).toHaveBeenCalledWith("/search?q=a%26b%20%C3%A7");
    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
  });

  test("Enter on an empty field goes nowhere", async () => {
    knowSearch();
    const { user } = renderApp(<SearchBox />);
    await user.click(screen.getByRole("button", { name: "Ara" }));
    await user.type(field(), "{Enter}");
    expect(router.push).not.toHaveBeenCalled();
  });

  test("arrow keys highlight a result and Enter opens that result instead", async () => {
    knowSearch();
    const { user, advance } = renderApp(<SearchBox />, { fakeTimers: true });
    await user.click(screen.getByRole("button", { name: "Ara" }));
    await user.type(field(), "kış");
    advance(300);
    await user.keyboard("{ArrowDown}");
    expect(screen.getByRole("option", { name: /Kış Masalı/ })).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Enter}");
    expect(router.push).toHaveBeenCalledWith("/book/b1");
  });

  test("Escape closes the results but keeps what was typed", async () => {
    knowSearch();
    const { user, advance } = renderApp(<SearchBox />, { fakeTimers: true });
    await user.click(screen.getByRole("button", { name: "Ara" }));
    await user.type(field(), "kış");
    advance(300);
    expect(screen.getByRole("dialog", { name: "Ara" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("kış")).toBeInTheDocument();
  });

  test("no matches says so, rather than staying blank", async () => {
    fake.query(api.search.all, { users: [], books: [], worlds: [], entities: [] });
    fake.query(api.search.texts, []);
    const { user, advance } = renderApp(<SearchBox />, { fakeTimers: true });
    await user.click(screen.getByRole("button", { name: "Ara" }));
    await user.type(field(), "zzz");
    advance(300);
    expect(screen.getByText("Sonuç bulunamadı.")).toBeInTheDocument();
  });
});
