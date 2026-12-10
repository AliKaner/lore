import { ENTITY_KINDS } from "../convex/entityKinds";
import { createWriting, editorBody, expect, signUp, t, test, uniqueWord } from "./helpers";

test.describe("a project", () => {
  test("a character record opens its form, an @mention chip leads to it and back, and the folder panel's state survives a reload", async ({ page, accounts }) => {
    const account = accounts.create();
    await signUp(page, account);
    const projectId = await createWriting(page, "project");
    await expect(page).toHaveURL(new RegExp(`/book/${projectId}$`));

    const folders = page.getByRole("complementary", { name: t("Klasörler") });
    await expect(folders.getByRole("tab", { name: t("Klasörler"), selected: true })).toBeVisible();

    // A new record of the kind "character": the menu asks only for a name.
    const characterName = `Mira ${uniqueWord("c")}`;
    await page.getByRole("button", { name: t("Yeni kayıt"), exact: true }).click();
    await page.getByRole("menuitem", { name: t(ENTITY_KINDS.character.label), exact: true }).click();
    const nameForm = page.getByRole("form", { name: t(ENTITY_KINDS.character.label) });
    await nameForm.getByRole("textbox", { name: t("Adı") }).fill(characterName);
    await nameForm.getByRole("button", { name: t("Ekle") }).click();

    // The record is a real character: its own form opens, with the name already in it.
    const entityName = page.getByRole("textbox", { name: t("Adı"), exact: true });
    await expect(entityName).toHaveValue(characterName);
    await expect(page.getByRole("textbox", { name: t("Kısa açıklama") })).toBeVisible();
    await expect(page).toHaveURL(/[?&]doc=/);
    const characterDoc = new URL(page.url()).searchParams.get("doc");
    await expect(folders.getByRole("treeitem", { name: new RegExp(characterName) })).toBeVisible();

    // A text document beside it, with an @mention of the character.
    await page.getByRole("button", { name: t("Belge"), exact: true }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("doc") !== null && url.searchParams.get("doc") !== characterDoc);
    const noteDoc = new URL(page.url()).searchParams.get("doc");
    const noteTitle = page.getByRole("textbox", { name: t("Belgenin adı"), exact: true });
    await noteTitle.fill(`Scene ${uniqueWord("s")}`);
    await noteTitle.press("Enter");
    const body = editorBody(page);
    await body.click();
    await page.keyboard.type(`Later, @${characterName.slice(0, 7)}`);
    const suggestions = page.getByRole("listbox", { name: t("Kayda bağla") });
    await expect(suggestions.getByRole("option", { name: new RegExp(characterName) })).toBeVisible();
    await page.keyboard.press("Enter");
    const chip = body.locator("[data-doc-link]");
    await expect(chip).toHaveAttribute("data-doc-link", `#doc-${characterDoc}`);
    await expect(chip).toContainText(characterName);
    await expect(page.getByText(t("Kaydedildi"), { exact: true })).toBeVisible();

    // Clicking the chip goes to the character, and "back" returns to the document with the chip still in it.
    await chip.locator(".doc-link-title").click();
    await expect(page).toHaveURL((url) => url.searchParams.get("doc") === characterDoc);
    await expect(entityName).toHaveValue(characterName);
    await page.getByRole("button", { name: new RegExp(`^${t("Geri: {title}", { title: "" })}`) }).click();
    await expect(page).toHaveURL((url) => url.searchParams.get("doc") === noteDoc);
    await expect(body.locator("[data-doc-link]")).toContainText(characterName);

    // The folder panel can be tucked away (leaving a slim rail) and docked on the other side; both survive a reload.
    const rail = folders.getByRole("button", { name: t("Klasörler"), exact: true, expanded: false });
    await folders.getByRole("button", { name: t("Klasörleri gizle") }).click();
    await expect(rail).toBeVisible();
    await expect(folders.getByRole("tree")).toHaveCount(0);
    await page.reload();
    await expect(rail).toBeVisible();
    await expect(folders.getByRole("tree")).toHaveCount(0);

    await rail.click();
    await expect(folders.getByRole("tree")).toBeVisible();
    await folders.getByRole("button", { name: t("Sağa al") }).click();
    await expect(folders.getByRole("button", { name: t("Sola al") })).toBeVisible();
    await page.reload();
    await expect(folders.getByRole("button", { name: t("Sola al") })).toBeVisible();
    await expect(folders.getByRole("treeitem", { name: new RegExp(characterName) })).toBeVisible();
    // The address still names the document the writer was in, and its text, chip included, is back.
    await expect(page).toHaveURL((url) => url.searchParams.get("doc") === noteDoc);
    await expect(body.locator("[data-doc-link]")).toContainText(characterName);
  });
});
