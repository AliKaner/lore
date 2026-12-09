import { describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import BookCover, { materialFor, swatchFor } from "@/components/BookCover";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const storageId = "s1" as Id<"_storage">;

describe("BookCover", () => {
  test("with no picture it draws a cover from the title and author, never a blank box", () => {
    fake.query(api.files.getUrl, null);
    renderApp(<BookCover title="Kış Masalı" author="ayse" />);
    const cover = screen.getByRole("img", { name: "Kış Masalı" });
    expect(cover).toHaveTextContent("Kış Masalı");
    expect(cover).toHaveTextContent("ayse");
  });

  test("does not ask for a file when there is no storage id", () => {
    fake.query(api.files.getUrl, () => {
      throw new Error("must not be asked");
    });
    renderApp(<BookCover title="Kış" />);
    expect(screen.getByRole("img", { name: "Kış" })).toBeInTheDocument();
  });

  test("while the picture's address is loading, the drawn cover stands in", () => {
    fake.query(api.files.getUrl, undefined);
    const { container } = renderApp(<BookCover storageId={storageId} title="Kış" />);
    expect(container.querySelector("img[src]")).toBeNull();
    expect(screen.getByRole("img", { name: "Kış" })).toBeInTheDocument();
  });

  test("with a picture it shows it, with the title as alt text", () => {
    fake.query(api.files.getUrl, "https://files.example/cover.png");
    renderApp(<BookCover storageId={storageId} title="Kış" />);
    expect(screen.getByRole("img", { name: "Kış" })).toHaveAttribute("src", "https://files.example/cover.png");
  });

  test("overlay writes the title and author over the picture only when asked", () => {
    fake.query(api.files.getUrl, "https://files.example/cover.png");
    const { rerender } = renderApp(<BookCover storageId={storageId} title="Kış" author="ayse" />);
    expect(screen.queryByText("ayse")).not.toBeInTheDocument();
    rerender(<BookCover storageId={storageId} title="Kış" author="ayse" overlay />);
    expect(screen.getByText("ayse")).toBeInTheDocument();
  });

  test("the old placeholder prop is shown as the author line unless it just repeats the title", () => {
    fake.query(api.files.getUrl, null);
    const { rerender } = renderApp(<BookCover title="Kış" placeholder="Kış" />);
    expect(screen.getByRole("img")).not.toHaveTextContent(/Kış.*Kış/);
    rerender(<BookCover title="Kış" placeholder="Ada" />);
    expect(screen.getByRole("img")).toHaveTextContent("Ada");
  });
});

describe("cover material and palette", () => {
  test("sci-fi is always foil, whatever the kind; otherwise the kind decides", () => {
    expect(materialFor("poetry", "sciFi")).toBe("foil");
    expect(materialFor(undefined)).toBe("leather");
    expect(materialFor("column")).toBe("newsprint");
  });

  test("the same title always gets the same colours, so a cover never changes between visits", () => {
    expect(swatchFor("leather", "Kış Masalı")).toEqual(swatchFor("leather", "Kış Masalı"));
    expect(swatchFor("paper", "")).toBeDefined();
  });
});
