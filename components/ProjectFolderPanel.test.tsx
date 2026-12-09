import { describe, expect, test, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import ProjectFolderPanel from "@/components/ProjectFolderPanel";
import { renderApp } from "@/components/testing/render";

function setup(props: Partial<Parameters<typeof ProjectFolderPanel>[0]> = {}) {
  const handlers = { onOpen: vi.fn(), onSide: vi.fn(), onResize: vi.fn(), onResizeEnd: vi.fn(), onView: vi.fn(), onExpand: vi.fn() };
  const view = renderApp(
    <ProjectFolderPanel open side="left" width={300} min={200} max={500} view="tree" expanded={false} {...handlers} {...props}>
      <p>folder tree</p>
    </ProjectFolderPanel>,
  );
  return { ...view, ...handlers };
}
const separator = () => screen.getByRole("separator", { name: "Klasör paneli genişliği" });

describe("ProjectFolderPanel views", () => {
  test("the header switches between the folders and the map", async () => {
    const { user, onView } = setup();
    expect(screen.getByRole("tab", { name: "Klasörler" })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("tab", { name: "Harita" }));
    expect(onView).toHaveBeenCalledWith("map");
  });

  test("the enlarge button is there only on the map, and asks for the big map", async () => {
    const tree = setup();
    expect(screen.queryByRole("button", { name: "Haritayı büyüt" })).not.toBeInTheDocument();
    tree.unmount();
    const { user, onExpand } = setup({ view: "map" });
    await user.click(screen.getByRole("button", { name: "Haritayı büyüt" }));
    expect(onExpand).toHaveBeenCalledWith(true);
  });

  test("while the big map is open the same button shrinks it back", async () => {
    const { user, onExpand } = setup({ view: "map", expanded: true });
    await user.click(screen.getByRole("button", { name: "Haritayı küçült" }));
    expect(onExpand).toHaveBeenCalledWith(false);
  });
});

describe("ProjectFolderPanel collapse", () => {
  test("open: shows its content and a hide button that reports closing", async () => {
    const { user, onOpen } = setup();
    expect(screen.getByText("folder tree")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Klasörleri gizle" }));
    expect(onOpen).toHaveBeenCalledWith(false);
  });

  test("collapsed: content is gone, a rail button reports opening", async () => {
    const { user, onOpen } = setup({ open: false });
    expect(screen.queryByText("folder tree")).not.toBeInTheDocument();
    expect(screen.queryByRole("separator")).not.toBeInTheDocument();
    const rail = screen.getByRole("button", { name: /Klasörleri göster|Klasörler/ });
    expect(rail).toHaveAttribute("aria-expanded", "false");
    await user.click(rail);
    expect(onOpen).toHaveBeenCalledWith(true);
  });
});

describe("ProjectFolderPanel dock side", () => {
  test("the swap button proposes the opposite side", async () => {
    const left = setup({ side: "left" });
    await left.user.click(screen.getByRole("button", { name: "Sağa al" }));
    expect(left.onSide).toHaveBeenCalledWith("right");
    left.unmount();
    const right = setup({ side: "right" });
    await right.user.click(screen.getByRole("button", { name: "Sola al" }));
    expect(right.onSide).toHaveBeenCalledWith("left");
  });
});

describe("ProjectFolderPanel width", () => {
  test("exposes its range to assistive tech", () => {
    setup();
    expect(separator()).toHaveAttribute("aria-valuemin", "200");
    expect(separator()).toHaveAttribute("aria-valuemax", "500");
    expect(separator()).toHaveAttribute("aria-valuenow", "300");
  });

  test("on a left dock, ArrowRight grows and ArrowLeft shrinks by a step; on a right dock it is the other way", () => {
    const left = setup({ side: "left" });
    fireEvent.keyDown(separator(), { key: "ArrowRight" });
    fireEvent.keyDown(separator(), { key: "ArrowLeft" });
    expect(left.onResizeEnd.mock.calls).toEqual([[316], [284]]);
    left.unmount();
    const right = setup({ side: "right" });
    fireEvent.keyDown(separator(), { key: "ArrowLeft" });
    fireEvent.keyDown(separator(), { key: "ArrowRight" });
    expect(right.onResizeEnd.mock.calls).toEqual([[316], [284]]);
  });

  test("keyboard resizing stops at the limits, and other keys do nothing", () => {
    const wide = setup({ width: 500 });
    fireEvent.keyDown(separator(), { key: "ArrowRight" });
    expect(wide.onResizeEnd).toHaveBeenCalledWith(500);
    wide.unmount();
    const narrow = setup({ width: 205 });
    fireEvent.keyDown(separator(), { key: "ArrowLeft" });
    expect(narrow.onResizeEnd).toHaveBeenCalledWith(200);
    fireEvent.keyDown(separator(), { key: "ArrowUp" });
    expect(narrow.onResizeEnd).toHaveBeenCalledTimes(1);
  });

  test("dragging resizes live toward the content, clamped, and commits the final width once", () => {
    const { onResize, onResizeEnd } = setup({ side: "left" });
    const pointer = { pointerId: 1 };
    fireEvent.pointerDown(separator(), { ...pointer, clientX: 300 });
    fireEvent.pointerMove(separator(), { ...pointer, clientX: 350 });
    fireEvent.pointerMove(separator(), { ...pointer, clientX: 900 });
    fireEvent.pointerUp(separator(), pointer);
    expect(onResize.mock.calls).toEqual([[350], [500]]);
    expect(onResizeEnd).toHaveBeenCalledExactlyOnceWith(500);
  });

  test("on a right dock, dragging left grows the panel", () => {
    const { onResize, onResizeEnd } = setup({ side: "right" });
    fireEvent.pointerDown(separator(), { pointerId: 1, clientX: 800 });
    fireEvent.pointerMove(separator(), { pointerId: 1, clientX: 740 });
    fireEvent.pointerUp(separator(), { pointerId: 1 });
    expect(onResize).toHaveBeenCalledWith(360);
    expect(onResizeEnd).toHaveBeenCalledWith(360);
  });
});
