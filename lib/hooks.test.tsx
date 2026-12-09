import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useDebounce } from "@/lib/useDebounce";
import { useNow } from "@/lib/useNow";
import { useBrowserOnline, useOnline } from "@/lib/useOnline";

const connection = { hasEverConnected: true, isWebSocketConnected: true, connectionRetries: 0 };
vi.mock("convex/react", () => ({ useConvexConnectionState: () => connection }));

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(connection, { hasEverConnected: true, isWebSocketConnected: true, connectionRetries: 0 });
});
afterEach(() => vi.useRealTimers());

describe("useDebounce", () => {
  test("starts with the value it is given", () => {
    const { result } = renderHook(() => useDebounce("a"));
    expect(result.current).toBe("a");
  });

  test("follows a change only after it has been still for the delay", () => {
    const { result, rerender } = renderHook(({ value }) => useDebounce(value, 300), { initialProps: { value: "a" } });
    rerender({ value: "b" });
    act(() => void vi.advanceTimersByTime(299));
    expect(result.current).toBe("a");
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current).toBe("b");
  });

  test("typing fast settles once, on the last value: every change restarts the wait", () => {
    const seen: string[] = [];
    const { rerender } = renderHook(({ value }) => (seen.push(useDebounce(value, 300)), null), { initialProps: { value: "k" } });
    for (const value of ["ki", "kit", "kita", "kitap"]) {
      act(() => void vi.advanceTimersByTime(200));
      rerender({ value });
    }
    expect(new Set(seen)).toEqual(new Set(["k"]));
    act(() => void vi.advanceTimersByTime(300));
    expect(seen.at(-1)).toBe("kitap");
    expect(seen).not.toContain("kit");
  });

  test("the default delay is 300ms", () => {
    const { result, rerender } = renderHook(({ value }) => useDebounce(value), { initialProps: { value: 1 } });
    rerender({ value: 2 });
    act(() => void vi.advanceTimersByTime(299));
    expect(result.current).toBe(1);
    act(() => void vi.advanceTimersByTime(1));
    expect(result.current).toBe(2);
  });

  test("a change back to the settled value leaves it unchanged", () => {
    const { result, rerender } = renderHook(({ value }) => useDebounce(value, 100), { initialProps: { value: "a" } });
    rerender({ value: "b" });
    rerender({ value: "a" });
    act(() => void vi.advanceTimersByTime(500));
    expect(result.current).toBe("a");
  });

  test("unmounting cancels the pending update", () => {
    const { rerender, unmount } = renderHook(({ value }) => useDebounce(value, 100), { initialProps: { value: "a" } });
    rerender({ value: "b" });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("useNow", () => {
  test("is the current time to the minute", () => {
    vi.setSystemTime(new Date("2026-03-04T10:15:42.500Z"));
    const { result } = renderHook(() => useNow());
    expect(result.current).toBe(new Date("2026-03-04T10:15:00.000Z").getTime());
  });

  test("ticks every half minute and changes only when the minute does", () => {
    vi.setSystemTime(new Date("2026-03-04T10:15:50.000Z"));
    const seen: number[] = [];
    renderHook(() => seen.push(useNow()));
    const first = seen.at(-1)!;
    act(() => void vi.advanceTimersByTime(30_000)); // 10:16:20 -> new minute
    const second = seen.at(-1)!;
    expect(second - first).toBe(60_000);
    act(() => void vi.advanceTimersByTime(30_000)); // 10:16:50 -> same minute
    expect(seen.at(-1)).toBe(second);
  });

  test("stops its timer when the component goes away", () => {
    const { unmount } = renderHook(() => useNow());
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("useBrowserOnline / useOnline", () => {
  const setNavigator = (online: boolean) => Object.defineProperty(navigator, "onLine", { configurable: true, get: () => online });
  afterEach(() => setNavigator(true));

  test("follows the browser's online and offline events", () => {
    setNavigator(true);
    const { result } = renderHook(() => useBrowserOnline());
    expect(result.current).toBe(true);
    act(() => {
      setNavigator(false);
      window.dispatchEvent(new Event("offline"));
    });
    expect(result.current).toBe(false);
    act(() => {
      setNavigator(true);
      window.dispatchEvent(new Event("online"));
    });
    expect(result.current).toBe(true);
  });

  test("a browser without a network is offline whatever Convex says", () => {
    setNavigator(false);
    expect(renderHook(() => useOnline()).result.current).toBe(false);
  });

  test("online while the socket is up, or the app has not reached the server yet, or only one retry has failed", () => {
    setNavigator(true);
    expect(renderHook(() => useOnline()).result.current).toBe(true);
    Object.assign(connection, { isWebSocketConnected: false, hasEverConnected: false, connectionRetries: 5 });
    expect(renderHook(() => useOnline()).result.current).toBe(true);
    Object.assign(connection, { hasEverConnected: true, connectionRetries: 1 });
    expect(renderHook(() => useOnline()).result.current).toBe(true);
  });

  test("offline once the server was reached, the socket is down and two retries have failed", () => {
    setNavigator(true);
    Object.assign(connection, { isWebSocketConnected: false, hasEverConnected: true, connectionRetries: 2 });
    expect(renderHook(() => useOnline()).result.current).toBe(false);
  });

  test("listeners are removed on unmount", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = renderHook(() => useBrowserOnline());
    unmount();
    for (const event of ["online", "offline"]) {
      const added = add.mock.calls.filter(([name]) => name === event).length;
      const removed = remove.mock.calls.filter(([name]) => name === event).length;
      expect(removed).toBe(added);
    }
    add.mockRestore();
    remove.mockRestore();
  });
});
