import { api } from "../convex/_generated/api";
import {
  anonymousClient,
  apiSession,
  apiSignUp,
  deleteAccountOnScreen,
  expect,
  newAccount,
  signIn,
  signUp,
  t,
  test,
  uniqueWord,
} from "./helpers";

test("deleting an account takes its writings with it, ends its sign-in and frees its username", async ({ page, browser, accounts }) => {
  const account = accounts.create();
  // The writer, with a public writing and a published chapter, made through the API; the rest is done on screen.
  const { convex, userId } = await apiSignUp(account);
  const title = `Soon gone ${uniqueWord("t")}`;
  const bookId = await convex.mutation(api.books.create, { title, visibility: "public" });
  const chapterId = await convex.mutation(api.chapters.create, {
    bookId,
    title: "Last words",
    content: `<p>${uniqueWord("w")} was here.</p>`,
    status: "published",
  });

  await signIn(page, account);
  await expect(page).toHaveURL(/\/my-writing$/);

  // Before: everyone can read the writing and open the writer's profile.
  const visitor = anonymousClient();
  expect(await visitor.query(api.books.get, { bookId })).not.toBeNull();
  expect(await visitor.query(api.chapters.get, { chapterId })).not.toBeNull();
  expect(await visitor.query(api.users.publicProfile, { userId })).not.toBeNull();

  // The form is guarded: the name has to be typed right and the password given before the button works...
  await page.goto("/account");
  await page.getByRole("button", { name: t("Hesabımı sil") }).click();
  const confirm = page.getByRole("button", { name: t("Hesabımı kalıcı olarak sil") });
  const typedName = page.getByLabel(t("Onaylamak için kullanıcı adını yaz: {name}", { name: `@${account.username}` }));
  const password = page.getByLabel(t("Şifren"));
  await expect(confirm).toBeDisabled();
  await typedName.fill(`${account.username}-nope`);
  await password.fill(account.password);
  await expect(confirm).toBeDisabled();
  await typedName.fill(account.username);
  await expect(confirm).toBeEnabled();

  // ...and a wrong password deletes nothing.
  await password.fill(`${account.password}-wrong`);
  await confirm.click();
  await expect(page.getByRole("alert").filter({ hasText: t("Şifren yanlış.") })).toBeVisible();
  await expect(page).toHaveURL(/\/account$/);
  expect(await apiSession(account)).not.toBeNull();
  expect(await visitor.query(api.books.get, { bookId })).not.toBeNull();

  // The right one deletes the account and signs the writer out.
  await password.fill(account.password);
  await confirm.click();
  await expect(page.getByRole("alert").filter({ hasText: t("Hesabın silindi.") })).toBeVisible();
  await expect(page).toHaveURL((url) => url.pathname === "/");
  await page.goto("/my-writing");
  await expect(page).toHaveURL(/\/sign-in\?next=/);

  // The same credentials open nothing any more: not on the sign-in screen, not through the API.
  await signIn(page, account);
  await expect(page.locator("#auth-error")).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in/);
  expect(await apiSession(account)).toBeNull();

  // The writer's data is gone for everybody. The profile at once; the writings once the clean-up behind the deletion has run.
  expect(await visitor.query(api.users.publicProfile, { userId })).toBeNull();
  await expect.poll(() => visitor.query(api.books.get, { bookId }), { timeout: 30_000 }).toBeNull();
  await expect.poll(() => visitor.query(api.chapters.get, { chapterId }), { timeout: 30_000 }).toBeNull();

  const reader = await browser.newContext(); // another browser: nobody signed in
  try {
    const readerPage = await reader.newPage();
    await readerPage.goto(`/book/${bookId}/chapter/${chapterId}`);
    await expect(readerPage.getByRole("heading", { name: t("Bu bölüm bulunamadı") })).toBeVisible();
    await readerPage.goto(`/book/${bookId}`);
    await expect(readerPage.getByRole("heading", { name: t("Bu yazı bulunamadı") })).toBeVisible();
    await expect(readerPage.getByText(title)).toHaveCount(0);
  } finally {
    await reader.close();
  }

  // The username is free again: somebody can take it, and starts with an empty desk, not the old writer's things.
  const successor = accounts.track({ username: account.username, password: newAccount().password });
  await signUp(page, successor);
  await expect(page.getByText(t("İlk yazın burada başlayacak"))).toBeVisible();
  await page.goto(`/book/${bookId}`);
  await expect(page.getByRole("heading", { name: t("Bu yazı bulunamadı") })).toBeVisible();

  // And that new account can be deleted on screen like any other.
  await deleteAccountOnScreen(page, successor);
  await expect(page.getByRole("alert").filter({ hasText: t("Hesabın silindi.") })).toBeVisible();
  expect(await apiSession(successor)).toBeNull();
});
