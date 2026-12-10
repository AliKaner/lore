import { api } from "../convex/_generated/api";
import { apiSession, expect, signUp, t, test, uniqueWord } from "./helpers";

test("a reader makes a public reading list, shares its link, and a signed-out visitor reads it until it turns private", async ({ page, browser, accounts }) => {
  const account = accounts.create();
  await signUp(page, account);
  const owner = await apiSession(account);
  if (!owner) throw new Error("the account just made cannot sign in");

  const bookTitle = `Lantern ${uniqueWord("b")}`;
  const secretTitle = `Hidden ${uniqueWord("s")}`;
  const listTitle = `Winter ${uniqueWord("l")}`;
  const description = `Cold nights ${uniqueWord("d")}`;
  const bookId = await owner.convex.mutation(api.books.create, { title: bookTitle, visibility: "public" });
  const secretId = await owner.convex.mutation(api.books.create, { title: secretTitle, visibility: "public" });

  // From the library: start a public list with a name and a description.
  await page.goto("/library");
  await page.getByRole("button", { name: t("Yeni liste") }).click();
  await page.getByLabel(t("Liste adı")).fill(listTitle);
  await page.getByLabel(t("Kısa bir açıklama (isteğe bağlı)")).fill(description);
  await page.getByRole("button", { name: t("Herkese açık"), exact: true }).click();
  await page.getByRole("button", { name: t("Oluştur"), exact: true }).click();
  const card = page.getByRole("link", { name: new RegExp(listTitle) });
  await expect(card).toBeVisible();

  // The book pages offer "Add to list" once the community is open; here the books go in through the API.
  const [{ _id: listId }] = await owner.convex.query(api.readingLists.mine, {});
  await owner.convex.mutation(api.readingLists.addBook, { listId, bookId });
  await owner.convex.mutation(api.readingLists.addBook, { listId, bookId: secretId });
  await expect(card).toContainText(t("{n} kitap", { n: 2 }));

  await card.click();
  await expect(page).toHaveURL(new RegExp(`/lists/${listId}$`));
  await expect(page.getByRole("heading", { level: 1, name: listTitle })).toBeVisible();
  await expect(page.getByText(description)).toBeVisible();

  // A signed-out visitor opens the link: the list and its books, none of the owner's controls.
  const visitor = await browser.newContext(); // another browser: nobody signed in
  try {
    const reader = await visitor.newPage();
    await reader.goto(`/lists/${listId}`);
    await expect(reader.getByRole("heading", { level: 1, name: listTitle })).toBeVisible();
    await expect(reader.getByText(description)).toBeVisible();
    await expect(reader.getByRole("link", { name: new RegExp(bookTitle) })).toBeVisible();
    await expect(reader.getByRole("button", { name: t("Düzenle") })).toHaveCount(0);
    await expect(reader.getByRole("button", { name: new RegExp(t("Listeden çıkar: {title}", { title: bookTitle }).replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")) })).toHaveCount(0);

    // A writing that goes private drops out of the list for the visitor, without being removed from it.
    await owner.convex.mutation(api.books.update, { bookId: secretId, visibility: "private" });
    await expect(reader.getByRole("link", { name: new RegExp(secretTitle) })).toHaveCount(0);
    await expect(reader.getByRole("link", { name: new RegExp(bookTitle) })).toBeVisible();

    // The owner reorders and removes from the list page.
    await page.getByRole("button", { name: t("Aşağı taşı: {title}", { title: bookTitle }) }).click();
    const titles = page.locator("ol > li a[href^='/book/']");
    await expect(titles.first()).toContainText(secretTitle);
    await page.getByRole("button", { name: t("Listeden çıkar: {title}", { title: secretTitle }) }).click();
    await expect(page.getByRole("link", { name: new RegExp(secretTitle) })).toHaveCount(0);

    // Back to private: the same address is no longer a list for the visitor.
    await page.getByRole("button", { name: t("Düzenle") }).click();
    await page.getByRole("button", { name: t("Gizli"), exact: true }).click();
    await page.getByRole("button", { name: t("Kaydet"), exact: true }).click();
    await expect(page.getByText(t("Gizli"), { exact: true }).first()).toBeVisible();
    await reader.reload();
    await expect(reader.getByRole("heading", { name: t("Liste bulunamadı") })).toBeVisible();
    await expect(reader.getByText(listTitle)).toHaveCount(0);
  } finally {
    await visitor.close();
  }
});
