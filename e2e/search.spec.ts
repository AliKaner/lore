import type { Page } from "@playwright/test";
import { api } from "../convex/_generated/api";
import { KINDS } from "../lib/writingKinds";
import { apiSession, createWriting, expect, openBookSettings, signUp, t, test, uniqueWord, writeChapter } from "./helpers";

// The header's search: an icon that opens a field, and a list of what matches
// as you type: writings by title, and texts by the words inside them.
async function searchFor(page: Page, text: string) {
  const open = page.getByRole("button", { name: t("Ara"), exact: true });
  const field = page.getByRole("searchbox", { name: t("Ara"), exact: true });
  // An icon clicked before the page has hydrated does nothing; click until the field is there.
  await expect(async () => {
    if (!(await field.isVisible())) await open.click({ timeout: 2_000 });
    await expect(field).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await field.fill(text);
  return page.getByRole("dialog", { name: t("Ara"), exact: true });
}

test("the header search finds a writing by its title and by a word inside its text, and only shows a private one to its writer", async ({ page, browser, accounts }) => {
  const account = accounts.create();
  await signUp(page, account);

  const bookId = await createWriting(page, "book");
  const titleWord = uniqueWord("t");
  const bookTitle = `Lantern ${titleWord}`;
  const textWord = uniqueWord("w");
  const chapterTitle = `Chapter ${uniqueWord("c")}`;

  // Name the writing from its settings: the title field saves when it loses focus.
  await openBookSettings(page);
  const titleField = page.getByPlaceholder(t(KINDS.book.untitled));
  await titleField.fill(bookTitle);
  await titleField.press("Tab");
  await page.keyboard.press("Escape");
  const chapterId = await writeChapter(page, { title: chapterTitle, text: `The ${textWord} kept ringing in the empty hall.` });

  // As the writer, from the desk: the title finds the writing, and a click opens it.
  await page.goto("/my-writing");
  let results = await searchFor(page, titleWord);
  const writing = results.getByRole("option").filter({ hasText: bookTitle });
  await expect(writing).toBeVisible();
  await expect(results.getByText(t("Yazılar"), { exact: true })).toBeVisible();
  await writing.click();
  await expect(page).toHaveURL(new RegExp(`/book/${bookId}$`));

  // A word inside the chapter finds the chapter, with the match marked in its snippet.
  results = await searchFor(page, textWord);
  const inText = results.getByRole("option").filter({ hasText: chapterTitle });
  await expect(inText).toBeVisible();
  await expect(results.getByText(t("Metinlerde"), { exact: true })).toBeVisible();
  await expect(inText.locator("mark")).toHaveText(textWord);
  await inText.click();
  await expect(page).toHaveURL(new RegExp(`/book/${bookId}/chapter/${chapterId}(/edit)?$`));

  // Enter on the field opens the full results page for the same words.
  results = await searchFor(page, titleWord);
  await page.getByRole("searchbox", { name: t("Ara"), exact: true }).press("Enter");
  await expect(page).toHaveURL(new RegExp(`/search\\?q=${titleWord}$`));
  await expect(page.getByRole("link", { name: new RegExp(bookTitle) })).toBeVisible();

  // Somebody else, signed out, finds nothing while the writing is private.
  const visitor = await browser.newContext(); // another browser: nobody signed in
  try {
    const reader = await visitor.newPage();
    await reader.goto("/discover");
    results = await searchFor(reader, titleWord);
    await expect(results.getByText(t("Sonuç bulunamadı."))).toBeVisible();
    results = await searchFor(reader, textWord);
    await expect(results.getByText(t("Sonuç bulunamadı."))).toBeVisible();

    // Once the writing is public and the chapter published, the same searches find them.
    const owner = await apiSession(account);
    if (!owner) throw new Error("the account just made cannot sign in");
    await owner.convex.mutation(api.books.update, { bookId, visibility: "public" });
    await owner.convex.mutation(api.chapters.update, { chapterId, status: "published" });

    await expect(results.getByRole("option").filter({ hasText: chapterTitle })).toBeVisible();
    results = await searchFor(reader, titleWord);
    await expect(results.getByRole("option").filter({ hasText: bookTitle })).toBeVisible();
  } finally {
    await visitor.close();
  }
});
