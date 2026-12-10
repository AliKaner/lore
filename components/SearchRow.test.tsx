import { describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { HitText, Snippet } from "@/components/SearchRow";
import { renderApp } from "@/components/testing/render";
import type { SearchHit } from "@/lib/searchHits";

const hit = (over: Partial<SearchHit>): SearchHit => ({ group: "book", id: "b1", href: "/book/b1", title: "Kızıl Fener", label: null, note: null, ...over });

describe("search rows of +18 writings", () => {
  test("a writing's row carries its +18 and smut marks", () => {
    renderApp(<HitText hit={hit({ adult: true, smut: true })} />);
    expect(screen.getByText("+18")).toBeInTheDocument();
    expect(screen.getByText("Smut")).toBeInTheDocument();
  });

  test("a plain writing's row carries none", () => {
    renderApp(<HitText hit={hit({})} />);
    expect(screen.queryByText("+18")).not.toBeInTheDocument();
  });

  test("a text row whose words the server withheld shows a blurred stand-in with the marker, and the title stays", () => {
    renderApp(<HitText hit={hit({ group: "text", title: "Liman", note: "Kızıl Fener", snippet: [], adult: true })} />);
    expect(screen.getByText("Liman")).toBeVisible();
    expect(screen.getByText("+18 · metin gizli")).toBeVisible();
    expect(screen.getByText("+18")).toBeInTheDocument();
  });

  test("a writer who gets the words sees them plainly, matched ones marked", () => {
    renderApp(<Snippet parts={[{ text: "bir ", hit: false }, { text: "fener", hit: true }]} adult />);
    expect(screen.getByText("fener").tagName).toBe("MARK");
    expect(screen.queryByText("+18 · metin gizli")).not.toBeInTheDocument();
  });

  test("a plain text row without words shows nothing", () => {
    const { container } = renderApp(<Snippet parts={[]} adult={false} />);
    expect(container.querySelector("span")).toBeNull();
  });
});
