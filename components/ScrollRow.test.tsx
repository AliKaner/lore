// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest";
import { cleanup, fireEvent, screen } from "@testing-library/react";
import ScrollRow from "@/components/ScrollRow";
import { renderApp } from "@/components/testing/render";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test("an arrow shows only on the side there is more to see", () => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100);
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(300);
  renderApp(<ScrollRow><div>araçlar</div></ScrollRow>);
  const box = screen.getByText("araçlar").parentElement!;
  expect(screen.queryByRole("button", { name: "Sola kaydır" })).toBeNull();
  screen.getByRole("button", { name: "Sağa kaydır" });

  box.scrollLeft = 200;
  fireEvent.scroll(box);
  screen.getByRole("button", { name: "Sola kaydır" });
  expect(screen.queryByRole("button", { name: "Sağa kaydır" })).toBeNull();
});
