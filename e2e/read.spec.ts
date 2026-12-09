import { api } from "../convex/_generated/api";
import {
  apiSession,
  openBookSettings,
  createWriting,
  expect,
  publishChapter,
  signUp,
  t,
  test,
  uniqueWord,
  writeChapter,
} from "./helpers";

test.describe("reading a published writing", () => {
  test("a +18 writing is held back from a signed-out reader until they confirm their age", async ({ page, browser, accounts }) => {
    const account = accounts.create();
    await signUp(page, account);

    const bookId = await createWriting(page, "book");
    const title = `Dusk ${uniqueWord("t")}`;
    const text = `The ferry left without ${uniqueWord("w")} a single passenger.`;

    // The writer flags the writing +18 in its settings, then writes and publishes it for anyone with the link.
    await openBookSettings(page);
    const adult = page.getByRole("button", { name: "+18", exact: true });
    await adult.click();
    await expect(adult).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");

    const chapterId = await writeChapter(page, { title, text });
    await publishChapter(page, "link");

    // The writer is never asked their age about their own writing.
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText(text)).toBeVisible();

    // Another reader, signed out: both the writing's page and the chapter hold back behind the gate.
    const visitor = await browser.newContext(); // another browser: nobody signed in
    try {
      const reader = await visitor.newPage();
      const gate = reader.getByRole("heading", { name: t("Bu yazı yetişkinlere göre") });
      const confirm = reader.getByRole("button", { name: t("18 yaşındayım ya da daha büyüğüm") });

      await reader.goto(`/book/${bookId}`);
      await expect(gate).toBeVisible();
      await expect(reader.getByText(title)).toHaveCount(0);

      await reader.goto(`/book/${bookId}/chapter/${chapterId}`);
      await expect(gate).toBeVisible();
      await expect(reader).toHaveURL(new RegExp(`/book/${bookId}/chapter/${chapterId}$`));
      // Not hidden by styling: the text is not on the page at all until the reader answers.
      await expect(reader.getByText(text)).toHaveCount(0);
      await expect(reader.getByRole("heading", { level: 1, name: title })).toHaveCount(0);

      await confirm.click();
      await expect(gate).toHaveCount(0);
      await expect(reader.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(reader.getByText(text)).toBeVisible();

      // The answer is remembered on that device: the next visit goes straight in.
      await reader.reload();
      await expect(reader.getByText(text)).toBeVisible();
      await expect(gate).toHaveCount(0);
    } finally {
      await visitor.close();
    }
  });

  test("a chapter opened under another writing's address is not found, and the +18 gate cannot be sidestepped", async ({ page, browser, accounts }) => {
    const account = accounts.create();
    await signUp(page, account);

    // One +18 writing made on screen, and a plain public one made through the API: the pair of ids is what is wrong.
    const adultBookId = await createWriting(page, "book");
    const secret = `The vault code was ${uniqueWord("s")} and nobody knew.`;
    await openBookSettings(page);
    await page.getByRole("button", { name: "+18", exact: true }).click();
    await expect(page.getByRole("button", { name: "+18", exact: true })).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Escape");
    const adultChapterId = await writeChapter(page, { title: `Locked ${uniqueWord("t")}`, text: secret });
    await publishChapter(page, "link");

    const owner = await apiSession(account);
    if (!owner) throw new Error("the account just made cannot sign in");
    const plainBookId = await owner.convex.mutation(api.books.create, { title: `Plain ${uniqueWord("p")}`, visibility: "public" });
    const plainChapter = await owner.convex.mutation(api.chapters.create, {
      bookId: plainBookId,
      title: "Plain chapter",
      content: "<p>Nothing to hide.</p>",
      status: "published",
    });

    const visitor = await browser.newContext();
    try {
      const reader = await visitor.newPage();
      // The plain writing's own chapter reads normally, so the not-found below is about the pairing and not about being signed out.
      await reader.goto(`/book/${plainBookId}/chapter/${plainChapter}`);
      await expect(reader.getByText("Nothing to hide.")).toBeVisible();

      // The +18 chapter under the plain writing's id: nothing of it is shown, no gate to confirm, just "not found".
      await reader.goto(`/book/${plainBookId}/chapter/${adultChapterId}`);
      await expect(reader.getByRole("heading", { name: t("Bu bölüm bulunamadı") })).toBeVisible();
      await expect(reader.getByText(secret)).toHaveCount(0);
      await expect(reader.getByRole("button", { name: t("18 yaşındayım ya da daha büyüğüm") })).toHaveCount(0);

      // And the other way round: the plain chapter under the +18 writing's id is not found either (the gate is not what answers).
      await reader.goto(`/book/${adultBookId}/chapter/${plainChapter}`);
      await expect(reader.getByRole("heading", { name: t("Bu yazı yetişkinlere göre") })).toBeVisible();
      await reader.getByRole("button", { name: t("18 yaşındayım ya da daha büyüğüm") }).click();
      await expect(reader.getByRole("heading", { name: t("Bu bölüm bulunamadı") })).toBeVisible();
      await expect(reader.getByText("Nothing to hide.")).toHaveCount(0);
    } finally {
      await visitor.close();
    }
  });
});
