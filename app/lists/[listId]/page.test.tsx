import { Suspense } from "react";
import { describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import ReadingListPage from "./page";

const listId = "l1" as Id<"readingLists">;
// `use()` reads a settled promise without suspending only when React can see it is settled.
const resolved = { listId };
const params = Object.assign(Promise.resolve(resolved), { status: "fulfilled", value: resolved });

function book(title: string, over: Record<string, unknown> = {}) {
  return { _id: `id-${title}`, title, kind: "book", adult: false, smut: false, mine: false, ...over };
}

function open(books: unknown[]) {
  fake.query(api.readingLists.get, {
    _id: listId,
    title: "Kış listesi",
    visibility: "public",
    updatedAt: 0,
    isOwner: false,
    owner: { _id: "u9", username: "okur" },
    books,
  });
  return renderApp(
    <Suspense fallback={null}>
      <ReadingListPage params={params} />
    </Suspense>,
  );
}

describe("a reading list holding +18 writings", () => {
  test("keeps them listed with their marks; cover and blurb are blurred until revealed, the title stays readable", async () => {
    const { user } = open([book("Kızıl", { adult: true, smut: true, description: "gizli özet" }), book("Düz", { description: "düz özet" })]);
    const row = (await screen.findByRole("link", { name: /Kızıl/ })).closest("li")!;
    expect(within(row).getByText("+18")).toBeInTheDocument();
    expect(within(row).getByText("Smut")).toBeInTheDocument();
    expect(within(row).getByText("Kızıl", { selector: "span.block" })).toBeVisible();
    expect(row.querySelectorAll("[inert]")).toHaveLength(2);
    expect(screen.getByText("düz özet")).toBeVisible();

    await user.click(within(row).getAllByRole("button", { name: "+18 · içerik gizli" })[0]);
    await user.click(screen.getByRole("button", { name: /18 yaşındayım/ }));
    expect(row.querySelectorAll("[inert]")).toHaveLength(0);
    expect(within(row).getByText("gizli özet")).toBeVisible();
  });

  test("a writing of the viewer's own is shown plainly", async () => {
    open([book("Benim", { adult: true, mine: true, description: "kendi özetim" })]);
    expect(await screen.findByText("kendi özetim")).toBeVisible();
    expect(screen.queryByRole("button", { name: "+18 · içerik gizli" })).not.toBeInTheDocument();
  });
});
