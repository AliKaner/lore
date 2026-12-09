import { beforeEach, describe, expect, test } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import RoomChat, { ChatUnread } from "@/components/RoomChat";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import { ROOM_EMOJI, ROOM_MESSAGE_MAX } from "@/convex/roomChat";

const now = Date.now();
const message = (id: string, over: Record<string, unknown> = {}) => ({ _id: id, kind: "text", body: "selam", isMe: false, userId: "u-ayse", avatarStorageId: null, username: "ayse", createdAt: now - 60_000, ...over });
const sent = () => fake.called(api.rooms.sendMessage).map((call) => call.args);

async function openChat(messages: unknown[] = []) {
  fake.query(api.rooms.messages, messages);
  const view = renderApp(<RoomChat code="ABC" />);
  await view.user.click(screen.getByRole("button", { name: /Sohbet/ }));
  return view;
}

beforeEach(() => {
  fake.query(api.rooms.messages, []);
  fake.query(api.rooms.mine, null);
});

describe("RoomChat sending", () => {
  test("Enter sends the trimmed text, clears the field, and an empty draft sends nothing", async () => {
    const { user } = await openChat();
    const field = screen.getByRole("textbox", { name: "Mesaj" });
    await user.type(field, "   {Enter}");
    expect(sent()).toEqual([]);
    await user.type(field, "  merhaba  {Enter}");
    expect(sent()).toEqual([{ kind: "text", body: "merhaba" }]);
    expect(field).toHaveValue("");
  });

  test("a message over the limit cannot be sent, and the counter says why", async () => {
    const { user } = await openChat();
    const field = screen.getByRole("textbox", { name: "Mesaj" });
    await user.click(field);
    await user.paste("a".repeat(ROOM_MESSAGE_MAX + 1));
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("button", { name: "Gönder" })).toBeDisabled();
    expect(screen.getByText(`${ROOM_MESSAGE_MAX + 1}/${ROOM_MESSAGE_MAX}`)).toBeInTheDocument();
    await user.type(field, "{Enter}");
    expect(sent()).toEqual([]);
  });

  test("exactly the limit is allowed", async () => {
    const { user } = await openChat();
    await user.click(screen.getByRole("textbox", { name: "Mesaj" }));
    await user.paste("a".repeat(ROOM_MESSAGE_MAX));
    await user.keyboard("{Enter}");
    expect(sent()).toHaveLength(1);
  });

  test("the counter stays hidden for short messages", async () => {
    const { user } = await openChat();
    await user.type(screen.getByRole("textbox", { name: "Mesaj" }), "kısa");
    expect(screen.queryByText(new RegExp(`/${ROOM_MESSAGE_MAX}$`))).not.toBeInTheDocument();
  });

  test("when sending fails the text comes back and the writer is told", async () => {
    fake.handle(api.rooms.sendMessage, () => {
      throw new Error("Çok hızlı yazıyorsun.");
    });
    const { user } = await openChat();
    const field = screen.getByRole("textbox", { name: "Mesaj" });
    await user.type(field, "merhaba{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Çok hızlı yazıyorsun.");
    expect(field).toHaveValue("merhaba");
  });
});

describe("RoomChat emoji", () => {
  test("the quick bar offers exactly the whitelist and sends one tap as an emoji message", async () => {
    const { user } = await openChat();
    const bar = screen.getByRole("group", { name: "Hızlı emoji" });
    expect(within(bar).getAllByRole("button").map((button) => button.textContent)).toEqual([...ROOM_EMOJI]);
    await user.click(within(bar).getAllByRole("button")[0]);
    expect(sent()).toEqual([{ kind: "emoji", body: ROOM_EMOJI[0] }]);
  });

  test("the picker inserts into the draft at the caret instead of sending", async () => {
    const { user } = await openChat();
    const field = screen.getByRole("textbox", { name: "Mesaj" });
    await user.type(field, "ab");
    await user.click(screen.getByRole("button", { name: "Emoji ekle" }));
    await user.click(within(screen.getByRole("group", { name: "Emoji seç" })).getByRole("button", { name: "🔥" }));
    expect(field).toHaveValue("ab🔥");
    expect(sent()).toEqual([]);
  });
});

describe("RoomChat list and unread", () => {
  test("others' messages carry their @name, mine do not; emoji messages are plain text", async () => {
    await openChat([message("1"), message("2", { isMe: true, body: "ben" }), message("3", { kind: "emoji", body: "🔥" })]);
    const list = screen.getByRole("list", { name: "Sohbet mesajları" });
    expect(within(list).getAllByText(/@ayse/)).toHaveLength(2);
    expect(within(list).getByText("ben")).toBeInTheDocument();
    expect(within(list).getByText("🔥")).toBeInTheDocument();
  });

  test("message text is rendered as text, never as markup", async () => {
    await openChat([message("1", { body: "<img src=x onerror=alert(1)>" })]);
    const list = screen.getByRole("list", { name: "Sohbet mesajları" });
    expect(list.querySelector("img")).toBeNull();
    expect(within(list).getByText("<img src=x onerror=alert(1)>")).toBeInTheDocument();
  });

  test("an empty room invites a hello", async () => {
    await openChat([]);
    expect(screen.getByText("Henüz mesaj yok; bir merhaba de.")).toBeInTheDocument();
  });

  test("unread counts only others' messages newer than last seen, caps at 9+, and opening marks all seen", async () => {
    const seenAt = now - 30_000;
    window.localStorage.setItem("booktion:oda-sohbet:ABC", String(seenAt));
    const msgs = [
      message("old", { createdAt: seenAt - 1000 }),
      message("mine", { isMe: true, createdAt: now - 1000 }),
      ...Array.from({ length: 11 }, (_, i) => message(`n${i}`, { createdAt: now - 20_000 + i })),
    ];
    fake.query(api.rooms.messages, msgs);
    const { user } = renderApp(<RoomChat code="ABC" />);
    expect(screen.getByRole("img", { name: "11 okunmamış mesaj" })).toHaveTextContent("9+");
    await user.click(screen.getByRole("button", { name: /Sohbet/ }));
    expect(screen.queryByRole("img", { name: /okunmamış/ })).not.toBeInTheDocument();
    expect(Number(window.localStorage.getItem("booktion:oda-sohbet:ABC"))).toBe(now - 20_000 + 10);
  });

  test("ChatUnread shows the exact count, and nothing at zero", () => {
    fake.query(api.rooms.messages, [message("1"), message("2", { isMe: true })]);
    const { container, unmount } = renderApp(<ChatUnread code="Z" />);
    expect(screen.getByRole("img", { name: "1 okunmamış mesaj" })).toHaveTextContent("1");
    unmount();
    fake.query(api.rooms.messages, [message("2", { isMe: true })]);
    const second = renderApp(<ChatUnread code="Z" />);
    expect(within(second.container).queryByRole("img")).not.toBeInTheDocument();
    expect(container).toBeDefined();
  });
});
