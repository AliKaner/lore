import { describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import ReadingListCard from "@/components/ReadingListCard";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import type { ReadingListSummary } from "@/convex/readingLists";

const cover = (title: string, over: Record<string, unknown> = {}) => ({ _id: `id-${title}`, title, adult: false, smut: false, mine: false, ...over });
const list = (covers: unknown[]) =>
  ({ _id: "l1", title: "Kış", visibility: "public", bookCount: covers.length, updatedAt: 0, covers }) as unknown as ReadingListSummary;

describe("ReadingListCard", () => {
  test("blurs a +18 cover in the stack and marks the list, while plain covers stay as they are", async () => {
    fake.query(api.files.getUrl, null);
    const { user, container } = renderApp(<ReadingListCard list={list([cover("Düz"), cover("Kızıl", { adult: true, smut: true })])} />);
    expect(screen.getByText("+18")).toBeInTheDocument();
    expect(screen.getByText("Smut")).toBeInTheDocument();
    expect(container.querySelectorAll("[inert]")).toHaveLength(1);
    expect(screen.getByRole("img", { name: "Düz" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "+18 · içerik gizli" }));
    await user.click(screen.getByRole("button", { name: /18 yaşındayım/ }));
    expect(container.querySelectorAll("[inert]")).toHaveLength(0);
    expect(screen.getByRole("img", { name: "Kızıl" })).toBeVisible();
  });

  test("covers of the viewer's own +18 writing are not blurred", () => {
    fake.query(api.files.getUrl, null);
    const { container } = renderApp(<ReadingListCard list={list([cover("Benim", { adult: true, mine: true })])} />);
    expect(container.querySelectorAll("[inert]")).toHaveLength(0);
  });

  test("a list without +18 writings keeps its stack decorative", () => {
    fake.query(api.files.getUrl, null);
    const { container } = renderApp(<ReadingListCard list={list([cover("Düz")])} />);
    expect(container.querySelector("[aria-hidden='true']")).not.toBeNull();
    expect(screen.queryByText("+18")).not.toBeInTheDocument();
  });
});
