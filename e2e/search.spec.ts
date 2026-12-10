import type { Page } from "@playwright/test";
import { api } from "../convex/_generated/api";
import { KINDS } from "../lib/writingKinds";
import { apiSession, apiSignUp, createWriting, expect, openBookSettings, signUp, t, test, uniqueWord, writeChapter } from "./helpers";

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

test("a +18 writing is never hidden: it is found and listed with its marks, blurred for a visitor until they confirm their age and click it", async ({ browser, accounts }) => {
  const account = accounts.create();
  const owner = await apiSignUp(account);
  const word = uniqueWord("m");
  const title = `Kızıl ${word}`;
  const blurb = `Gizli özet ${word}`;
  const bookId = await owner.convex.mutation(api.books.create, { title, description: blurb, visibility: "public", smut: true });
  const listId = await owner.convex.mutation(api.readingLists.create, { title: `Liste ${word}`, visibility: "public" });
  await owner.convex.mutation(api.readingLists.addBook, { listId, bookId });

  const visitor = await browser.newContext(); // nobody signed in, age not confirmed
  try {
    const page = await visitor.newPage();

    // The search finds it, with both marks next to the title.
    await page.goto(`/search?q=${word}`);
    const hit = page.getByRole("link", { name: new RegExp(title) });
    await expect(hit).toBeVisible();
    await expect(hit.getByText("+18", { exact: true })).toBeVisible();
    await expect(hit.getByText("Smut", { exact: true })).toBeVisible();

    // A list holding it shows it too: marked, title readable, cover and blurb blurred.
    await page.goto(`/lists/${listId}`);
    const row = page.getByRole("listitem").filter({ hasText: title });
    await expect(row.getByText("+18", { exact: true })).toBeVisible();
    await expect(row.getByText("Smut", { exact: true })).toBeVisible();
    await expect(row.locator(".truncate").filter({ hasText: title })).toBeVisible();
    const hidden = row.getByRole("button", { name: t("+18 · içerik gizli") });
    await expect(hidden).toHaveCount(2);
    await expect(row.locator("[inert]").filter({ hasText: blurb })).toHaveCount(1);

    // A click asks for the age first; cancelling keeps it blurred.
    await hidden.first().click();
    await expect(page).toHaveURL(new RegExp(`/lists/${listId}$`));
    await page.getByRole("button", { name: t("Vazgeç") }).click();
    await expect(row.locator("[inert]")).toHaveCount(2);

    // Confirming reveals this item, and the page stays where it is.
    await hidden.first().click();
    await page.getByRole("button", { name: t("18 yaşındayım ya da daha büyüğüm") }).click();
    await expect(row.locator("[inert]")).toHaveCount(0);
    await expect(row.getByText(blurb)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/lists/${listId}$`));
  } finally {
    await visitor.close();
  }
});
