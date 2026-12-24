import { afterEach, describe, expect, test, vi } from "vitest";
import { render, renderHook } from "@testing-library/react";
import { OwlTransitionProvider, useOwlLeave, useOwlTransition } from "@/components/OwlTransition";
import { reloadAt } from "@/lib/reload";

vi.mock("@/lib/reload", () => ({ reloadAt: vi.fn() }));
import { router } from "@/components/testing/router";

function reducedMotion(on: boolean) {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query) => ({ matches: on && query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
  );
}
const wrapper = ({ children }: { children: React.ReactNode }) => <OwlTransitionProvider>{children}</OwlTransitionProvider>;

afterEach(() => vi.restoreAllMocks());

describe("OwlTransitionProvider contract", () => {
  test("the hooks refuse to work without the provider", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useOwlLeave())).toThrow(/OwlTransitionProvider/);
    expect(() => renderHook(() => useOwlTransition())).toThrow(/OwlTransitionProvider/);
  });

  test("renders its children and no overlay at rest", () => {
    const { container, getByText } = render(
      <OwlTransitionProvider>
        <p>page</p>
      </OwlTransitionProvider>,
    );
    expect(getByText("page")).toBeInTheDocument();
    expect(container.querySelector("[aria-hidden]")).toBeNull();
    expect(document.documentElement).not.toHaveAttribute("data-owl-transit");
  });

  test("with reduced motion, a transition is just a navigation: no overlay, no colour flood", () => {
    reducedMotion(true);
    const { result } = renderHook(() => useOwlTransition(), { wrapper });
    result.current(document.body, "/my-writing");
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/my-writing");
    expect(document.documentElement).not.toHaveAttribute("data-owl-transit");
  });

  test("with reduced motion, leaving runs the action first, then replaces the page", async () => {
    reducedMotion(true);
    const order: string[] = [];
    vi.mocked(reloadAt).mockImplementation(() => void order.push("replace"));
    const { result } = renderHook(() => useOwlLeave(), { wrapper });
    await result.current(async () => void order.push("action"), "/");
    expect(order).toEqual(["action", "replace"]);
    expect(reloadAt).toHaveBeenCalledWith("/");
  });

  test("a failing action (sign-out error) still leaves the page rather than trapping the writer", async () => {
    reducedMotion(true);
    const { result } = renderHook(() => useOwlLeave(), { wrapper });
    await result.current(() => Promise.reject(new Error("offline")), "/");
    expect(reloadAt).toHaveBeenCalledWith("/");
  });

  test("with motion, starting covers the page at once (the overlay mounts and the root is flagged) but does not navigate until the owl is in the middle", () => {
    reducedMotion(false);
    const { result } = renderHook(() => useOwlTransition(), { wrapper });
    result.current(document.body, "/books");
    expect(document.documentElement).toHaveAttribute("data-owl-transit");
    expect(router.push).not.toHaveBeenCalled();
  });
});
