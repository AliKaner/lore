import { chapterTitleField, createWriting, editorBody, expect, saveStatus, signUp, t, test, uniqueWord } from "./helpers";

test("a new writer signs up, writes a chapter, sees it saved, and finds it again after a reload", async ({ page, accounts }) => {
  const account = accounts.create();
  await signUp(page, account);

  // Signing up lands on the desk, which greets the writer by name and has nothing on it yet.
  await expect(page.getByText(`@${account.username}`)).toBeVisible();
  await expect(page.getByText(t("İlk yazın burada başlayacak"))).toBeVisible();

  const bookId = await createWriting(page, "book");
  await expect(page).toHaveURL(new RegExp(`/book/${bookId}/write$`));

  const title = `Chapter ${uniqueWord("t")}`;
  const sentence = `The lighthouse keeper counted ${uniqueWord("w")} gulls at dawn.`;
  await chapterTitleField(page).fill(title);
  await editorBody(page).click();
  await page.keyboard.type(sentence);

  // The bar says the words are being kept, and then that they are saved.
  await expect(saveStatus(page)).toContainText(t("Kaydedildi"));
  // The first save opens the draft at its own address, so a reload comes back to it.
  await expect(page).toHaveURL(new RegExp(`/book/${bookId}/chapter/[^/]+/edit$`));

  await page.reload();
  await expect(chapterTitleField(page)).toHaveValue(title);
  await expect(editorBody(page)).toContainText(sentence);
  await expect(saveStatus(page)).toContainText(t("Kaydedildi"));

  // The text really reached the server: the desk counts one writing and the words in it.
  await page.goto("/my-writing");
  const words = sentence.split(" ").length;
  await expect(page.getByText(`${t("{n} yazı", { n: 1 })} · ${t("{n} kelime", { n: words })}`)).toBeVisible();
});
