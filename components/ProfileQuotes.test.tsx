import { describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import ProfileQuotes from "@/components/ProfileQuotes";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const quote = (id: string, over: Record<string, unknown> = {}) => ({
  _id: id,
  quote: "bir alıntı",
  adult: false,
  smut: false,
  createdAt: 0,
  bookId: "b1",
  chapterId: "c1",
  bookTitle: "Kitap",
  chapterTitle: "Liman",
  ...over,
});

describe("ProfileQuotes", () => {
  test("a quote from a +18 writing stays listed: the words are withheld, a blurred stand-in, the marks and a way into the book show", () => {
    fake.query(api.quotes.forUser, [quote("q1", { quote: null, adult: true, smut: true, bookId: "b9", chapterId: "c9", bookTitle: "Kızıl" })]);
    const { container } = renderApp(<ProfileQuotes userId={"u1" as Id<"users">} />);
    expect(screen.getByText("+18 bir yazıdan alıntı gizlendi.")).toBeVisible();
    expect(container.querySelector("[aria-hidden='true'].blur-sm")).not.toBeNull();
    expect(screen.getByText("+18")).toBeInTheDocument();
    expect(screen.getByText("Smut")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Kızıl · Liman/ });
    expect(link).toHaveAttribute("href", "/book/b9/chapter/c9");
    expect(link).toHaveTextContent("Bağlamda gör");
  });

  test("a plain quote shows its words, and a reader's own +18 quote (sent in full) shows too", () => {
    fake.query(api.quotes.forUser, [quote("q1"), quote("q2", { quote: "kendi alıntım", adult: true })]);
    renderApp(<ProfileQuotes userId={"u1" as Id<"users">} />);
    expect(screen.getByText("“bir alıntı”")).toBeVisible();
    expect(screen.getByText("“kendi alıntım”")).toBeVisible();
    expect(screen.queryByText("Bağlamda gör", { exact: false })).not.toBeInTheDocument();
  });

  test("nothing at all when there are no quotes", () => {
    fake.query(api.quotes.forUser, []);
    const { container } = renderApp(<ProfileQuotes userId={"u1" as Id<"users">} />);
    expect(container.querySelector("section")).toBeNull();
  });
});
