import { beforeEach, describe, expect, test } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import { WritingRoomPanel } from "@/components/WritingRoom";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const HIDDEN_KEY = "booktion:oda-paneli";
const POSITION_KEY = "booktion:oda-paneli-konum";

beforeEach(() => {
  // A 1000x800 screen and a 240x120 panel; jsdom does no layout of its own.
  Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: 1000 });
  Object.defineProperty(document.documentElement, "clientHeight", { configurable: true, value: 800 });
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, value: 240 });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, value: 120 });
  const now = Date.now();
  fake.query(api.rooms.mine, {
    code: "ABC",
    members: [
      { isMe: true, userId: "u-ben", avatarStorageId: null, username: "ben", words: 130, startWords: 100, lastSeenAt: now },
      { isMe: false, userId: "u-ayse", avatarStorageId: null, username: "ayse", words: 300, startWords: 100, lastSeenAt: now },
    ],
  });
  fake.query(api.rooms.messages, []);
});

const panel = () => screen.getByRole("button", { name: "Taşı" }).closest("div[style]") as HTMLElement;
const savedPosition = () => JSON.parse(window.localStorage.getItem(POSITION_KEY) ?? "null");

describe("WritingRoomPanel", () => {
  test("renders nothing outside a room", () => {
    fake.query(api.rooms.mine, null);
    const { container } = renderApp(<WritingRoomPanel />);
    expect(container.querySelector("button")).toBeNull();
  });

  test("lists members with their words gained since joining, me first as 'Sen'", () => {
    renderApp(<WritingRoomPanel />);
    expect(screen.getByText("Sen")).toBeInTheDocument();
    expect(screen.getByText("@ayse")).toBeInTheDocument();
    expect(screen.getByText("30")).toBeInTheDocument();
    expect(screen.getByText("200")).toBeInTheDocument();
  });

  test("hiding collapses to a pill with the member count and remembers it; the pill brings the panel back", async () => {
    const { user } = renderApp(<WritingRoomPanel />);
    await user.click(screen.getByRole("button", { name: "Gizle" }));
    expect(window.localStorage.getItem(HIDDEN_KEY)).toBe("1");
    expect(screen.queryByText("@ayse")).not.toBeInTheDocument();
    const pill = screen.getByRole("button", { name: "Birlikte yazanlar" });
    expect(pill).toHaveTextContent("2");
    await user.click(pill);
    expect(window.localStorage.getItem(HIDDEN_KEY)).toBe("0");
    expect(screen.getByText("@ayse")).toBeInTheDocument();
  });

  test("starts hidden when the writer left it hidden", () => {
    window.localStorage.setItem(HIDDEN_KEY, "1");
    renderApp(<WritingRoomPanel />);
    expect(screen.queryByText("@ayse")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Birlikte yazanlar" })).toBeInTheDocument();
  });

  test("arrow keys on the grip move it and the place is persisted; the reset button appears and restores the default corner", async () => {
    const { user } = renderApp(<WritingRoomPanel />);
    expect(screen.queryByRole("button", { name: "Konumu sıfırla" })).not.toBeInTheDocument();
    const grip = screen.getByRole("button", { name: "Taşı" });
    grip.focus();
    await user.keyboard("{ArrowLeft}{ArrowUp}");
    expect(savedPosition()).toEqual({ right: 32, bottom: 32 });
    expect(panel()).toHaveStyle({ right: "32px", bottom: "32px" });
    await user.click(screen.getByRole("button", { name: "Konumu sıfırla" }));
    expect(window.localStorage.getItem(POSITION_KEY)).toBeNull();
    expect(panel()).toHaveStyle({ right: "16px", bottom: "16px" });
  });

  test("it can never be moved off screen", async () => {
    const { user } = renderApp(<WritingRoomPanel />);
    screen.getByRole("button", { name: "Taşı" }).focus();
    for (let i = 0; i < 4; i++) await user.keyboard("{Shift>}{ArrowRight}{/Shift}");
    expect(savedPosition().right).toBe(8);
  });

  test("a saved position survives a reload (remount)", () => {
    window.localStorage.setItem(POSITION_KEY, JSON.stringify({ right: 120, bottom: 90 }));
    renderApp(<WritingRoomPanel />);
    expect(panel()).toHaveStyle({ right: "120px", bottom: "90px" });
  });

  test("garbage in storage falls back to the default corner", () => {
    window.localStorage.setItem(POSITION_KEY, "{\"right\":\"x\"}");
    renderApp(<WritingRoomPanel />);
    expect(panel()).toHaveStyle({ right: "16px", bottom: "16px" });
  });

  test("dragging the header moves the panel by the pointer's travel and saves it; a tiny press is not a drag", () => {
    renderApp(<WritingRoomPanel />);
    const handle = screen.getByRole("button", { name: "Taşı" }).parentElement as HTMLElement;
    const pointer = { pointerId: 1, isPrimary: true, button: 0 };
    fireEvent.pointerDown(handle, { ...pointer, clientX: 500, clientY: 500 });
    fireEvent.pointerUp(handle, { ...pointer, clientX: 502, clientY: 501 });
    expect(window.localStorage.getItem(POSITION_KEY)).toBeNull();

    fireEvent.pointerDown(handle, { ...pointer, clientX: 500, clientY: 500 });
    fireEvent.pointerMove(handle, { ...pointer, clientX: 450, clientY: 480 });
    fireEvent.pointerUp(handle, { ...pointer, clientX: 450, clientY: 480 });
    expect(savedPosition()).toEqual({ right: 66, bottom: 36 });
  });
});
