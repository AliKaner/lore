import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { KINDS } from "../lib/writingKinds";
import { anonymousClient, createWriting, expect, openBookSettings, publishChapter, signUp, t, test, uniqueWord, writeChapter } from "./helpers";

// Whether a writing is finished: the writer's switch in the writing's
// settings, the badge on its page, and the Completed tab of Discover.
async function completedIds(): Promise<Id<"books">[]> {
  const page = await anonymousClient().query(api.books.listPublic, { paginationOpts: { numItems: 100, cursor: null }, sort: "complete" });
  return page.page.map((book) => book._id);
}

test("a writer marks a writing complete: the page shows the badge, and Discover lists it under Completed until it is ongoing again", async ({ page, browser, accounts }) => {
  const account = accounts.create();
  await signUp(page, account);

  const bookId = await createWriting(page, "book");
  const bookTitle = `Finale ${uniqueWord("t")}`;
  const completeSwitch = page.getByRole("button", { name: t("Tamamlandı"), exact: true });

  // Name it and mark it complete from its settings.
  await openBookSettings(page);
  const titleField = page.getByPlaceholder(t(KINDS.book.untitled));
  await titleField.fill(bookTitle);
  await titleField.press("Tab");
  await expect(completeSwitch).toHaveAttribute("aria-pressed", "false");
  await completeSwitch.click();
  await expect(completeSwitch).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  const chapterId = await writeChapter(page, { title: `Last ${uniqueWord("c")}`, text: `The last page, ${uniqueWord("w")}.` });
  await publishChapter(page, "link");

  // Its page says so, for the writer and for a signed-out reader.
  await page.goto(`/book/${bookId}`);
  await expect(page.getByText(t("Tamamlandı"), { exact: true })).toBeVisible();
  await expect(page.getByText(t("Devam ediyor"), { exact: true })).toHaveCount(0);

  const visitor = await browser.newContext(); // another browser: nobody signed in
  try {
    const reader = await visitor.newPage();
    await reader.goto(`/book/${bookId}`);
    await expect(reader.getByText(t("Tamamlandı"), { exact: true })).toBeVisible();

    // The server's Completed list has it, with the writer's name.
    expect(await completedIds()).toContain(bookId);
    const [listed] = (await anonymousClient().query(api.books.listPublic, { paginationOpts: { numItems: 1, cursor: null }, sort: "complete" })).page;
    expect(listed).toMatchObject({ _id: bookId, status: "complete", author: account.username });

    // Discover shows it under Completed — once the community is big enough to open it.
    const community = await anonymousClient().query(api.books.communityStatus, {});
    await reader.goto("/discover");
    if (community.open) {
      await reader.getByRole("group", { name: t("Sırala") }).getByRole("button", { name: t("Tamamlananlar"), exact: true }).click();
      const card = reader.getByRole("link", { name: new RegExp(bookTitle) });
      await expect(card).toBeVisible();
      await expect(card.getByText(t("Tamamlandı"), { exact: true })).toBeVisible();
      await expect(card.getByText(`@${account.username}`)).toBeVisible();
    } else {
      await expect(reader.getByRole("heading", { level: 1, name: t("Keşfet yakında açılıyor") })).toBeVisible();
    }

    // Back to ongoing: the badge changes and Completed drops it.
    await page.goto(`/book/${bookId}/chapter/${chapterId}/edit`);
    await openBookSettings(page);
    await completeSwitch.click();
    await expect(completeSwitch).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Escape");
    await page.goto(`/book/${bookId}`);
    await expect(page.getByText(t("Devam ediyor"), { exact: true })).toBeVisible();
    await expect.poll(async () => (await completedIds()).includes(bookId)).toBe(false);
  } finally {
    await visitor.close();
  }
});
