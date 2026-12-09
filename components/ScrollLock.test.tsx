import { describe, expect, test } from "vitest";
import { render, waitFor } from "@testing-library/react";
import ScrollLock from "@/components/ScrollLock";

const locked = () => document.documentElement.hasAttribute("data-scroll-locked");

describe("ScrollLock", () => {
  test("the page is locked while a modal dialog is on screen, and free again when it goes", async () => {
    render(<ScrollLock />);
    expect(locked()).toBe(false);

    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    document.body.append(dialog);
    await waitFor(() => expect(locked()).toBe(true));

    dialog.remove();
    await waitFor(() => expect(locked()).toBe(false));
  });

  test("a dim backdrop marked data-scroll-lock locks it too, and a plain popover does not", async () => {
    render(<ScrollLock />);
    const popover = document.createElement("div");
    popover.setAttribute("role", "dialog");
    document.body.append(popover);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(locked()).toBe(false);

    const backdrop = document.createElement("button");
    backdrop.setAttribute("data-scroll-lock", "");
    document.body.append(backdrop);
    await waitFor(() => expect(locked()).toBe(true));
    backdrop.remove();
    popover.remove();
    await waitFor(() => expect(locked()).toBe(false));
  });

  test("leaving the page leaves nothing locked", async () => {
    const { unmount } = render(<ScrollLock />);
    const dialog = document.createElement("div");
    dialog.setAttribute("aria-modal", "true");
    document.body.append(dialog);
    await waitFor(() => expect(locked()).toBe(true));
    unmount();
    expect(locked()).toBe(false);
    dialog.remove();
  });
});
