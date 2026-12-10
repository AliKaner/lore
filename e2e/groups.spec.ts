import type { Page } from "@playwright/test";
import { api } from "../convex/_generated/api";
import { apiSession, expect, signUp, t, test, uniqueWord } from "./helpers";

// Selects `words` in the chapter being read, as a reader dragging over them would.
async function selectWords(page: Page, words: string) {
  await page.evaluate((wanted) => {
    const root = document.querySelector(".ProseMirror");
    if (!root) throw new Error("no chapter text on the page");
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = (node as Text).data.indexOf(wanted);
      if (at < 0) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + wanted.length);
      const selection = window.getSelection()!;
      selection.removeAllRanges();
      selection.addRange(range);
      return;
    }
    throw new Error(`"${wanted}" is not in the chapter text`);
  }, words);
}

test("a writer shares a private writing with a reading group, a member reports a typo, the writer accepts it, and stopping the sharing ends the reading", async ({ page, browser, accounts }) => {
  const writer = accounts.create();
  const member = accounts.create();
  await signUp(page, writer);

  const memberContext = await browser.newContext();
  try {
    const reader = await memberContext.newPage();
    await signUp(reader, member);

    // The writer has a private writing with a published chapter and a misspelled word in it.
    const owner = await apiSession(writer);
    if (!owner) throw new Error("the account just made cannot sign in");
    const bookTitle = `Harbour ${uniqueWord("b")}`;
    const typo = "recieved";
    const marker = uniqueWord("w");
    const bookId = await owner.convex.mutation(api.books.create, { title: bookTitle, visibility: "private" });
    const chapterId = await owner.convex.mutation(api.chapters.create, {
      bookId,
      title: "The letter",
      content: JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", content: [{ type: "text", text: `The keeper ${typo} a parcel ${marker} at dawn.` }] }],
      }),
      status: "published",
    });
    const chapterPath = `/book/${bookId}/chapter/${chapterId}`;
    const sentence = (word: string) => `The keeper ${word} a parcel ${marker} at dawn.`;

    // Before any sharing the member cannot read it.
    await reader.goto(chapterPath);
    await expect(reader.getByText(marker)).toHaveCount(0);

    // The writer starts a group and invites the member by username.
    const groupName = `Saturday ${uniqueWord("g")}`;
    await page.goto("/groups");
    await page.getByLabel(t("Grubun adı")).fill(groupName);
    await page.getByRole("button", { name: t("Grubu kur") }).click();
    await expect(page).toHaveURL(/\/groups\/[^/]+$/);
    await expect(page.getByRole("heading", { level: 1, name: groupName })).toBeVisible();
    const groupPath = new URL(page.url()).pathname;
    await page.getByLabel(t("Kullanıcı adı"), { exact: true }).fill(member.username);
    await page.getByRole("button", { name: t("Davet et") }).click();
    await expect(page.getByText(t("davet bekliyor"))).toBeVisible();

    // With only the owner seated there is nobody to share with yet.
    await expect(page.getByRole("button", { name: t("Bir yazı paylaş") })).toBeDisabled();
    await expect(page.getByText(t("Önce gruba en az bir kişi katılsın."))).toBeVisible();

    // The member accepts.
    await reader.goto("/groups");
    const invitation = reader.getByRole("region", { name: t("Okuma grubu davetleri") });
    await expect(invitation.getByText(groupName)).toBeVisible();
    await invitation.getByRole("button", { name: t("Kabul et") }).click();
    await expect(reader.getByRole("link", { name: new RegExp(groupName) })).toBeVisible();

    // The writer shares the private writing with a note.
    await page.reload();
    await page.getByRole("button", { name: t("Bir yazı paylaş") }).click();
    const picker = page.getByRole("dialog", { name: t("Bir yazı paylaş") });
    await picker.getByPlaceholder(t("ör. yazım hatalarına bak")).fill("please check the spelling");
    await picker.getByRole("listitem").filter({ hasText: bookTitle }).getByRole("button", { name: t("Paylaş"), exact: true }).click();
    await expect(page.getByRole("link", { name: bookTitle })).toBeVisible();

    // The member sees it in the group and can read the chapter.
    await reader.goto(groupPath);
    await expect(reader.getByText("please check the spelling")).toBeVisible();
    await reader.getByRole("link", { name: bookTitle }).click();
    await expect(reader).toHaveURL(new RegExp(`/book/${bookId}$`));
    await reader.goto(chapterPath);
    await expect(reader.locator(".ProseMirror")).toContainText(sentence(typo));

    // The member selects the misspelled word and reports it.
    await selectWords(reader, typo);
    await reader.getByRole("button", { name: t("Yazım hatası bildir") }).click();
    const popover = reader.getByRole("dialog", { name: t("Yazım hatası bildir") });
    await popover.getByLabel(t("Doğru yazım")).fill("received");
    await popover.getByRole("button", { name: t("Gönder") }).click();
    await expect(reader.getByText(t("Önerin yazara gönderildi."))).toBeVisible();

    // The writer sees one suggestion waiting on the group page, and who made it only there.
    await page.goto(groupPath);
    await expect(page.getByText(t("{n} açık öneri", { n: 1 }))).toBeVisible();
    await page.goto(chapterPath);
    const suggestion = page.getByRole("listitem").filter({ hasText: typo });
    await expect(suggestion).toContainText(`@${member.username}`);
    await expect(suggestion).toContainText("received");

    // One click applies it: the chapter now reads with the right spelling.
    await suggestion.getByRole("button", { name: t("Kabul et") }).click();
    await expect(page.locator(".ProseMirror")).toContainText(sentence("received"));
    await expect(page.locator(".ProseMirror")).not.toContainText(typo);
    await page.reload();
    await expect(page.locator(".ProseMirror")).toContainText(sentence("received"));

    // Stopping the sharing ends the member's reading at once.
    await page.goto(groupPath);
    await page.getByRole("button", { name: t("Paylaşımı kaldır") }).click();
    await expect(page.getByText(t("Henüz paylaşılan yazı yok."))).toBeVisible();
    await reader.reload();
    await expect(reader.getByText(marker)).toHaveCount(0);
  } finally {
    await memberContext.close();
  }
});
