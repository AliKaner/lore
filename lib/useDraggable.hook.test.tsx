import { beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useDraggable } from "@/lib/useDraggable";

const KEY = "booktion:test-box";

type PointerInit = { x?: number; y?: number; id?: number; button?: number; primary?: boolean };
const pointer = ({ x = 0, y = 0, id = 1, button = 0, primary = true }: PointerInit = {}) =>
  ({ clientX: x, clientY: y, pointerId: id, button, isPrimary: primary, currentTarget: { setPointerCapture: vi.fn() } }) as never;
const keyDown = (key: string, shiftKey = false) => ({ key, shiftKey, preventDefault: vi.fn() });
const asKeyEvent = (e: ReturnType<typeof keyDown>) => e as never;

function setup(stored?: unknown) {
  if (stored !== undefined) window.localStorage.setItem(KEY, typeof stored === "string" ? stored : JSON.stringify(stored));
  return renderHook(() => useDraggable(KEY));
}
const saved = () => window.localStorage.getItem(KEY);

// A box 200x100 in a 1000x600 window.
function attach(result: { current: ReturnType<typeof useDraggable> }) {
  const el = document.createElement("div");
  Object.defineProperty(el, "offsetWidth", { value: 200 });
  Object.defineProperty(el, "offsetHeight", { value: 100 });
  Object.defineProperty(document.documentElement, "clientWidth", { configurable: true, value: 1000 });
  Object.defineProperty(document.documentElement, "clientHeight", { configurable: true, value: 600 });
  act(() => result.current.anchor(el));
}

beforeEach(() => window.localStorage.clear());

describe("useDraggable: where the box sits", () => {
  test("starts in the default corner, not yet moved", () => {
    const { result } = setup();
    expect(result.current.style).toEqual({ right: 16, bottom: 16 });
    expect(result.current.moved).toBe(false);
    expect(result.current.dragging).toBe(false);
  });

  test("restores a saved place, and ignores a damaged one", () => {
    expect(setup({ right: 120, bottom: 80 }).result.current.style).toEqual({ right: 120, bottom: 80 });
    for (const junk of ["{no", { right: "1", bottom: 2 }, { right: null }, "null"]) {
      window.localStorage.clear();
      expect(setup(junk).result.current.style).toEqual({ right: 16, bottom: 16 });
    }
  });

  test("a saved place is shown clamped to the screen, but kept as saved", () => {
    const { result } = setup({ right: 5000, bottom: 5000 });
    attach(result);
    expect(result.current.style).toEqual({ right: 1000 - 200 - 8, bottom: 600 - 100 - 8 });
    expect(JSON.parse(saved()!)).toEqual({ right: 5000, bottom: 5000 });
  });
});

describe("useDraggable: dragging", () => {
  test("a press that stays under the threshold is a click: nothing moves or is saved", () => {
    const { result } = setup();
    act(() => result.current.pointerProps.onPointerDown(pointer({ x: 500, y: 500 })));
    act(() => result.current.pointerProps.onPointerMove(pointer({ x: 502, y: 501 })));
    expect(result.current.dragging).toBe(false);
    act(() => result.current.pointerProps.onPointerUp(pointer({ x: 502, y: 501 })));
    expect(saved()).toBeNull();
    expect(result.current.consumeDragClick()).toBe(false);
  });

  test("dragging left and up grows the inset from the right and bottom edges", () => {
    const { result } = setup();
    act(() => result.current.pointerProps.onPointerDown(pointer({ x: 500, y: 500 })));
    act(() => result.current.pointerProps.onPointerMove(pointer({ x: 450, y: 480 })));
    expect(result.current.dragging).toBe(true);
    expect(result.current.style).toEqual({ right: 16 + 50, bottom: 16 + 20 });
  });

  test("releasing saves the place, and the release's own click is swallowed exactly once", () => {
    const { result } = setup();
    act(() => result.current.pointerProps.onPointerDown(pointer({ x: 500, y: 500 })));
    act(() => result.current.pointerProps.onPointerMove(pointer({ x: 400, y: 450 })));
    act(() => result.current.pointerProps.onPointerUp(pointer({ x: 400, y: 450 })));
    expect(JSON.parse(saved()!)).toEqual({ right: 116, bottom: 66 });
    expect(result.current.moved).toBe(true);
    expect(result.current.dragging).toBe(false);
    let first = false;
    act(() => void (first = result.current.consumeDragClick()));
    expect(first).toBe(true);
    // The state change is rendered before the next click arrives.
    expect(result.current.consumeDragClick()).toBe(false);
  });

  test("the release is judged by its own coordinates, even if the last move was never rendered", () => {
    const { result } = setup();
    act(() => result.current.pointerProps.onPointerDown(pointer({ x: 500, y: 500 })));
    act(() => result.current.pointerProps.onPointerUp(pointer({ x: 300, y: 500 })));
    expect(JSON.parse(saved()!)).toEqual({ right: 216, bottom: 16 });
  });

  test("a drag cannot push the box off screen: it stops a margin from every edge", () => {
    const { result } = setup();
    attach(result);
    act(() => result.current.pointerProps.onPointerDown(pointer({ x: 500, y: 500 })));
    act(() => result.current.pointerProps.onPointerMove(pointer({ x: 9000, y: 9000 })));
    expect(result.current.style).toEqual({ right: 8, bottom: 8 });
    act(() => result.current.pointerProps.onPointerMove(pointer({ x: -9000, y: -9000 })));
    expect(result.current.style).toEqual({ right: 792, bottom: 492 });
    act(() => result.current.pointerProps.onPointerUp(pointer({ x: -9000, y: -9000 })));
    expect(JSON.parse(saved()!)).toEqual({ right: 792, bottom: 492 });
  });

  test("only the primary button and primary pointer start a drag", () => {
    const { result } = setup();
    act(() => result.current.pointerProps.onPointerDown(pointer({ x: 500, y: 500, button: 2 })));
    act(() => result.current.pointerProps.onPointerDown(pointer({ x: 500, y: 500, primary: false })));
    act(() => result.current.pointerProps.onPointerMove(pointer({ x: 300, y: 300 })));
    expect(result.current.dragging).toBe(false);
    expect(result.current.style).toEqual({ right: 16, bottom: 16 });
  });

  test("moves and releases from another pointer (a second finger) are ignored", () => {
    const { result } = setup();
    act(() => result.current.pointerProps.onPointerDown(pointer({ x: 500, y: 500, id: 1 })));
    act(() => result.current.pointerProps.onPointerMove(pointer({ x: 300, y: 300, id: 2 })));
    expect(result.current.dragging).toBe(false);
    act(() => result.current.pointerProps.onPointerUp(pointer({ x: 300, y: 300, id: 2 })));
    expect(saved()).toBeNull();
  });

  test("a cancelled pointer (system gesture) ends the press like a release", () => {
    const { result } = setup();
    act(() => result.current.pointerProps.onPointerDown(pointer({ x: 500, y: 500 })));
    act(() => result.current.pointerProps.onPointerMove(pointer({ x: 450, y: 500 })));
    act(() => result.current.pointerProps.onPointerCancel(pointer({ x: 450, y: 500 })));
    expect(result.current.dragging).toBe(false);
    expect(JSON.parse(saved()!)).toEqual({ right: 66, bottom: 16 });
  });

  test("blocked storage does not break dragging", () => {
    const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const { result } = setup();
    act(() => result.current.pointerProps.onPointerDown(pointer({ x: 500, y: 500 })));
    act(() => result.current.pointerProps.onPointerUp(pointer({ x: 400, y: 500 })));
    expect(result.current.style.right).toBe(116);
    spy.mockRestore();
  });
});

describe("useDraggable: reset and keyboard", () => {
  test("double-click puts the box back and forgets the saved place", () => {
    const { result } = setup({ right: 300, bottom: 200 });
    act(() => result.current.pointerProps.onDoubleClick());
    expect(result.current.style).toEqual({ right: 16, bottom: 16 });
    expect(result.current.moved).toBe(false);
    expect(saved()).toBeNull();
  });

  test("arrows nudge by 16px (64 with Shift) toward the pressed edge, and are saved", () => {
    const { result } = setup();
    const press = (key: string, shift = false) => {
      const e = keyDown(key, shift);
      act(() => result.current.keyProps.onKeyDown(asKeyEvent(e)));
      return e;
    };
    expect(press("ArrowLeft").preventDefault).toHaveBeenCalled();
    expect(result.current.style).toEqual({ right: 32, bottom: 16 });
    press("ArrowUp", true);
    expect(result.current.style).toEqual({ right: 32, bottom: 80 });
    press("ArrowRight");
    press("ArrowDown");
    expect(result.current.style).toEqual({ right: 16, bottom: 64 });
    expect(JSON.parse(saved()!)).toEqual({ right: 16, bottom: 64 });
  });

  test("arrows cannot walk the box off screen", () => {
    const { result } = setup({ right: 20, bottom: 20 });
    attach(result);
    act(() => result.current.keyProps.onKeyDown(asKeyEvent(keyDown("ArrowRight"))));
    act(() => result.current.keyProps.onKeyDown(asKeyEvent(keyDown("ArrowRight"))));
    expect(result.current.style.right).toBe(8);
  });

  test("Home and Escape reset; other keys are left alone (typing is not swallowed)", () => {
    const { result } = setup({ right: 300, bottom: 200 });
    for (const key of ["Home", "Escape"]) {
      window.localStorage.setItem(KEY, JSON.stringify({ right: 300, bottom: 200 }));
      const e = keyDown(key);
      act(() => result.current.keyProps.onKeyDown(asKeyEvent(e)));
      expect(e.preventDefault).toHaveBeenCalled();
      expect(saved()).toBeNull();
    }
    const other = keyDown("a");
    act(() => result.current.keyProps.onKeyDown(asKeyEvent(other)));
    expect(other.preventDefault).not.toHaveBeenCalled();
  });
});
