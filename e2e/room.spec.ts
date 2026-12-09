import { ROOM_EMOJI } from "../convex/roomChat";
import { expect, signUp, t, test, uniqueWord } from "./helpers";

test("a writer opens a room, chats in it, hides and shows the panel and drags it where they like", async ({ page, accounts }) => {
  const account = accounts.create();
  await signUp(page, account);

  // Open a room from the header; the floating panel appears as soon as there is one.
  await page.getByRole("button", { name: t("Birlikte yaz"), exact: true }).click();
  await page.getByRole("button", { name: t("Oda aç"), exact: true }).click();
  const leave = page.getByRole("button", { name: t("Odadan çık"), exact: true });
  await expect(leave).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(leave).toHaveCount(0);

  const panel = page.locator("div.fixed", { has: page.getByRole("button", { name: t("Taşı"), exact: true }) });
  await expect(panel).toBeVisible();
  await expect(panel.getByText(t("Sen"), { exact: true })).toBeVisible();

  // Chat: a line of text, then a one-tap emoji. Both are the writer's own, so they are listed as sent.
  await panel.getByRole("button", { name: t("Sohbet"), exact: true }).click();
  const messages = panel.getByRole("list", { name: t("Sohbet mesajları") });
  await expect(messages.getByText(t("Henüz mesaj yok; bir merhaba de."))).toBeVisible();

  const line = `Good morning ${uniqueWord("m")}`;
  await panel.getByRole("textbox", { name: t("Mesaj"), exact: true }).fill(line);
  await panel.getByRole("button", { name: t("Gönder"), exact: true }).click();
  await expect(messages.getByText(line, { exact: true })).toBeVisible();
  await expect(panel.getByRole("textbox", { name: t("Mesaj"), exact: true })).toHaveValue("");

  const emoji = ROOM_EMOJI[3];
  await panel.getByRole("button", { name: t("{emoji} gönder", { emoji }) }).click();
  await expect(messages.getByText(emoji, { exact: true })).toBeVisible();
  await expect(messages.getByRole("listitem")).toHaveCount(2);
  // The empty-room hint is gone once there is something to read.
  await expect(messages.getByText(t("Henüz mesaj yok; bir merhaba de."))).toHaveCount(0);

  // The panel can be tucked into a small chip and brought back; the choice is kept on this device.
  await panel.getByRole("button", { name: t("Gizle"), exact: true }).click();
  const chip = page.getByRole("button", { name: t("Birlikte yazanlar"), exact: true });
  await expect(chip).toBeVisible();
  await expect(panel.getByRole("button", { name: t("Sohbet"), exact: true })).toHaveCount(0);
  await page.reload();
  await expect(chip).toBeVisible();
  await chip.click();
  await expect(panel).toBeVisible();
  await expect(chip).toHaveCount(0);

  // The panel can be dragged by its handle, and stays where it was dropped, also after a reload. Its place is
  // its distance from the window's right and bottom edges (its height changes with the chat open or shut).
  const insets = () =>
    panel.evaluate((el) => {
      const box = el.getBoundingClientRect();
      const root = document.documentElement;
      return { right: Math.round(root.clientWidth - box.right), bottom: Math.round(root.clientHeight - box.bottom) };
    });
  await expect.poll(insets).toEqual({ right: 16, bottom: 16 });

  const grip = await panel.getByText(t("Birlikte yazanlar"), { exact: true }).boundingBox();
  if (!grip) throw new Error("the room panel's handle has no box");
  const from = { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 300, from.y - 200, { steps: 12 });
  await page.mouse.up();

  await expect.poll(insets).toEqual({ right: 316, bottom: 216 });
  const reset = panel.getByRole("button", { name: t("Konumu sıfırla"), exact: true });
  await expect(reset).toBeVisible();

  await page.reload();
  await expect(panel).toBeVisible();
  await expect.poll(insets).toEqual({ right: 316, bottom: 216 });

  // "Reset position" puts it back in its corner.
  await reset.click();
  await expect.poll(insets).toEqual({ right: 16, bottom: 16 });
  await expect(reset).toHaveCount(0);

  // Leaving the room takes the panel away.
  await page.getByRole("button", { name: t("Birlikte yaz"), exact: true }).click();
  await leave.click();
  await expect(panel).toHaveCount(0);
});
