import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { usePopupPosition } from "@/lib/popupPosition";

function viewport(width: number, height: number) {
  Object.assign(window, { innerWidth: width, innerHeight: height });
}

type Rect = { left: number; right: number; top: number; bottom: number };
function trigger(rect: Rect) {
  const current = { rect };
  const el = { getBoundingClientRect: () => ({ ...current.rect, width: current.rect.right - current.rect.left, height: current.rect.bottom - current.rect.top }) } as unknown as HTMLElement;
  return { ref: { current: el }, move: (next: Rect) => void (current.rect = next) };
}

const button = (right: number, bottom = 40): Rect => ({ left: right - 40, right, top: bottom - 32, bottom });

beforeEach(() => viewport(1000, 700));
afterEach(() => vi.restoreAllMocks());

describe("usePopupPosition", () => {
  test("hidden until opened, and a closed popup is never positioned", () => {
    const { ref } = trigger(button(500));
    const { result } = renderHook(() => usePopupPosition(ref, false, 240));
    expect(result.current).toEqual({ visibility: "hidden" });
  });

  test("a menu opens right-aligned under its trigger, 8px below it", () => {
    const { ref } = trigger(button(500, 40));
    const { result } = renderHook(() => usePopupPosition(ref, true, 240));
    expect(result.current).toMatchObject({ left: 260, top: 48, width: 240, visibility: "visible" });
  });

  test("it never leaves the left edge: at least an 8px gutter", () => {
    const { ref } = trigger(button(100));
    const { result } = renderHook(() => usePopupPosition(ref, true, 240));
    expect(result.current.left).toBe(8);
  });

  test("it never leaves the right edge, even for a trigger that sits past it", () => {
    const { ref } = trigger(button(1300));
    const { result } = renderHook(() => usePopupPosition(ref, true, 240));
    expect(result.current.left).toBe(1000 - 240 - 8);
  });

  test("a menu wider than the screen shrinks to fit within the gutters", () => {
    viewport(300, 700);
    const { ref } = trigger(button(250));
    const { result } = renderHook(() => usePopupPosition(ref, true, 480));
    expect(result.current).toMatchObject({ width: 284, left: 8 });
  });

  test("for any trigger and width the menu lies inside the viewport horizontally", () => {
    for (const vw of [320, 768, 1440]) {
      viewport(vw, 700);
      for (const right of [-100, 0, 50, vw / 2, vw, vw + 200]) {
        for (const width of [120, 240, 600]) {
          const { ref } = trigger(button(right));
          const { result } = renderHook(() => usePopupPosition(ref, true, width));
          const { left, width: w } = result.current as { left: number; width: number };
          expect(left, `vw=${vw} right=${right} width=${width}`).toBeGreaterThanOrEqual(8);
          expect(left + w, `vw=${vw} right=${right} width=${width}`).toBeLessThanOrEqual(vw - 8 + 1e-9);
        }
      }
    }
  });

  test("a trigger near the bottom keeps the top 120px above the edge, and the menu gets at least 160px", () => {
    const { ref } = trigger(button(500, 690));
    const { result } = renderHook(() => usePopupPosition(ref, true, 240));
    expect(result.current.top).toBe(700 - 120);
    expect(result.current.maxHeight).toBe(160);
  });

  test("maxHeight is the room left under the menu, minus the gutter", () => {
    const { ref } = trigger(button(500, 40));
    const { result } = renderHook(() => usePopupPosition(ref, true, 240));
    expect(result.current.maxHeight).toBe(700 - 48 - 8);
  });

  test("follows the trigger when the window is resized or anything scrolls", () => {
    const t = trigger(button(500, 40));
    const { result } = renderHook(() => usePopupPosition(t.ref, true, 240));
    expect(result.current.top).toBe(48);
    t.move(button(500, 140));
    act(() => void window.dispatchEvent(new Event("scroll")));
    // The scroll listener is registered in the capture phase on window, so a window scroll reaches it.
    expect(result.current.top).toBe(148);
    viewport(500, 700);
    act(() => void window.dispatchEvent(new Event("resize")));
    expect(result.current.left).toBe(Math.min(Math.max(8, 500 - 240), 500 - 240 - 8));
  });

  test("closing it again and unmounting remove the listeners", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const { ref } = trigger(button(500));
    const { unmount } = renderHook(() => usePopupPosition(ref, true, 240));
    unmount();
    for (const event of ["resize", "scroll"]) {
      expect(remove.mock.calls.filter(([n]) => n === event).length).toBe(add.mock.calls.filter(([n]) => n === event).length);
    }
  });

  test("with no trigger element yet, it stays hidden instead of throwing", () => {
    const { result } = renderHook(() => usePopupPosition({ current: null }, true, 240));
    expect(result.current).toEqual({ visibility: "hidden" });
  });
});
