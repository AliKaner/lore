import { beforeEach, describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import type { DiscoverSort } from "@/convex/books";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import Discover from "./page";

type Args = { sort?: DiscoverSort; kind?: string; genre?: string; tag?: string };

function book(title: string, extra: Record<string, unknown> = {}) {
  return {
    _id: `id-${title}`,
    title,
    kind: "book",
    author: "yazar",
    likeCount: 4,
    shareCount: 1,
    ownerId: "u1",
    visibility: "public",
    ...extra,
  };
}

// The queries the page asked, to see what each choice sends to the server.
let asked: { name: "listPublic" | "searchPublic"; args: Args }[] = [];

function shelf(answer: (args: Args) => { results: unknown[]; status?: string }) {
  fake.query(api.books.listPublic, (args: Record<string, unknown>) => {
    asked.push({ name: "listPublic", args: args as Args });
    return answer(args as Args);
  });
}

beforeEach(() => {
  asked = [];
  fake.query(api.users.me, null);
  fake.query(api.books.communityStatus, { open: true, bookCount: 120, threshold: 100 });
  fake.query(api.bookTags.popularTags, []);
  fake.query(api.bookTags.searchPublic, (args: Record<string, unknown>) => {
    asked.push({ name: "searchPublic", args: args as Args });
    return [book("Kış masalı")];
  });
});

const sortGroup = () => screen.getByRole("group", { name: "Sırala" });
const kindGroup = () => screen.getByRole("group", { name: "Türe göre filtrele" });
const genreGroup = () => screen.queryByRole("group", { name: "Edebî türe göre filtrele" });
const lastAsk = () => asked.filter((entry) => entry.name === "listPublic").at(-1)?.args;

describe("Discover while the community is closed", () => {
  test("says it is opening soon and asks for nothing from the shelf", () => {
    fake.query(api.books.communityStatus, { open: false, bookCount: 12, threshold: 100 });
    shelf(() => ({ results: [] }));
    renderApp(<Discover />);
    expect(screen.getByRole("heading", { name: "Keşfet yakında açılıyor" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Sırala" })).not.toBeInTheDocument();
    expect(asked).toEqual([]);
  });
});

describe("Discover cards", () => {
  test("show the writer, kind, status and likes of each writing", () => {
    shelf(() => ({
      results: [book("Bitmiş roman", { status: "complete" }), book("Süren öykü", { kind: "story", author: null })],
    }));
    renderApp(<Discover />);
    const done = screen.getByRole("link", { name: /Bitmiş roman/ });
    expect(done).toHaveAttribute("href", "/book/id-Bitmiş roman");
    expect(within(done).getByText("Tamamlandı")).toBeInTheDocument();
    expect(within(done).getByText("@yazar · 4 beğeni · 1 paylaşım")).toBeInTheDocument();

    const going = screen.getByRole("link", { name: /Süren öykü/ });
    expect(within(going).getByText("Devam ediyor")).toBeInTheDocument();
    expect(within(going).getByText("4 beğeni · 1 paylaşım")).toBeInTheDocument();
  });

  test("a +18 writing stays listed with its badges, its cover and blurb blurred until the reader reveals them", async () => {
    shelf(() => ({ results: [book("Yetişkin", { adult: true, smut: true, description: "gizli özet" })] }));
    const { user } = renderApp(<Discover />);
    const card = screen.getByRole("link", { name: /Yetişkin/ });
    expect(within(card).getByText("+18")).toBeInTheDocument();
    expect(within(card).getByText("Smut")).toBeInTheDocument();
    expect(within(card).getByRole("heading", { name: /Yetişkin/ })).toBeVisible();
    expect(card.querySelectorAll("[inert]")).toHaveLength(2);

    await user.click(within(card).getAllByRole("button", { name: "+18 · içerik gizli" })[0]);
    await user.click(screen.getByRole("button", { name: /18 yaşındayım/ }));
    expect(card.querySelectorAll("[inert]")).toHaveLength(0);
    expect(within(card).getByText("gizli özet")).toBeVisible();
  });

  test("a writer's own +18 writing is not blurred for them, and a plain one never is", () => {
    fake.query(api.users.me, { _id: "u1" });
    shelf(() => ({ results: [book("Benim", { adult: true, description: "açık özet" }), book("Düz", { description: "düz özet" })] }));
    renderApp(<Discover />);
    expect(screen.queryByRole("button", { name: "+18 · içerik gizli" })).not.toBeInTheDocument();
    expect(screen.getByText("açık özet")).toBeVisible();
    expect(within(screen.getByRole("link", { name: /Benim/ })).getByText("+18")).toBeInTheDocument();
  });
});

describe("Discover sorting", () => {
  test("starts with the newest and asks for each choice's own list", async () => {
    shelf((args) => ({
      results: [book(args.sort === "complete" ? "Bitmiş" : args.sort === "popular" ? "Çok okunan" : args.sort === "rising" ? "Yükselen" : "Yeni")],
    }));
    const { user } = renderApp(<Discover />);
    expect(lastAsk()).toEqual({ sort: "new" });
    expect(within(sortGroup()).getByRole("button", { name: "Yeni" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("link", { name: /Yeni/ })).toBeInTheDocument();

    for (const [label, sort, title] of [
      ["Popüler", "popular", "Çok okunan"],
      ["Yükselenler", "rising", "Yükselen"],
      ["Tamamlananlar", "complete", "Bitmiş"],
    ] as const) {
      await user.click(within(sortGroup()).getByRole("button", { name: label }));
      expect(lastAsk()).toEqual({ sort });
      expect(within(sortGroup()).getByRole("button", { name: label })).toHaveAttribute("aria-pressed", "true");
      expect(within(sortGroup()).getByRole("button", { name: "Yeni" })).toHaveAttribute("aria-pressed", "false");
      expect(screen.getByRole("link", { name: new RegExp(title) })).toBeInTheDocument();
    }
  });

  test("an empty choice says nothing matches instead of inviting a first writing", async () => {
    shelf((args) => ({ results: args.sort === "complete" ? [] : [book("Biri")] }));
    const { user } = renderApp(<Discover />);
    await user.click(within(sortGroup()).getByRole("button", { name: "Tamamlananlar" }));
    expect(screen.getByText("Bu seçimle eşleşen bir yazı yok.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "İlkini sen yaz" })).not.toBeInTheDocument();
  });

  test("an empty shelf with nothing chosen invites the first writing", () => {
    shelf(() => ({ results: [] }));
    renderApp(<Discover />);
    expect(screen.getByRole("link", { name: "İlkini sen yaz" })).toHaveAttribute("href", "/new");
  });

  test("a page the server cut short still offers to look further", () => {
    shelf(() => ({ results: [], status: "CanLoadMore" }));
    renderApp(<Discover />);
    expect(screen.getByRole("button", { name: "Daha fazla göster" })).toBeInTheDocument();
    expect(screen.queryByText("Bu seçimle eşleşen bir yazı yok.")).not.toBeInTheDocument();
  });
});

describe("Discover filters", () => {
  test("kind and genre join the sort in what is asked, and a pressed choice is pressed again to clear", async () => {
    shelf(() => ({ results: [book("Bir")] }));
    const { user } = renderApp(<Discover />);
    await user.click(within(sortGroup()).getByRole("button", { name: "Popüler" }));
    await user.click(within(kindGroup()).getByRole("button", { name: "Öykü" }));
    await user.click(within(genreGroup()!).getByRole("button", { name: "Fantastik" }));
    expect(lastAsk()).toEqual({ sort: "popular", kind: "story", genre: "fantasy" });

    await user.click(within(genreGroup()!).getByRole("button", { name: "Tümü" }));
    expect(lastAsk()).toEqual({ sort: "popular", kind: "story" });
    await user.click(within(kindGroup()).getByRole("button", { name: "Tümü" }));
    expect(lastAsk()).toEqual({ sort: "popular" });
  });

  test("genres only go with books and stories: choosing another kind hides them and drops the genre", async () => {
    shelf(() => ({ results: [book("Bir")] }));
    const { user } = renderApp(<Discover />);
    await user.click(within(genreGroup()!).getByRole("button", { name: "Korku" }));
    expect(lastAsk()).toEqual({ sort: "new", genre: "horror" });

    await user.click(within(kindGroup()).getByRole("button", { name: "Şiir" }));
    expect(genreGroup()).not.toBeInTheDocument();
    expect(lastAsk()).toEqual({ sort: "new", kind: "poetry" });

    await user.click(within(kindGroup()).getByRole("button", { name: "Kitap" }));
    expect(within(genreGroup()!).getByRole("button", { name: "Korku" })).toHaveAttribute("aria-pressed", "false");
  });

  test("a tag search carries the same sort and filters", async () => {
    shelf(() => ({ results: [book("Bir")] }));
    const { user } = renderApp(<Discover />);
    await user.click(within(sortGroup()).getByRole("button", { name: "Tamamlananlar" }));
    await user.click(within(genreGroup()!).getByRole("button", { name: "Romantik" }));
    await user.type(screen.getByRole("textbox", { name: "Etikete göre ara (ör. zaman yolculuğu)" }), "kış{Enter}");
    expect(asked.filter((entry) => entry.name === "searchPublic").at(-1)?.args).toEqual({ tag: "kış", sort: "complete", genre: "romance" });
    expect(screen.getByRole("link", { name: /Kış masalı/ })).toBeInTheDocument();
  });
});
