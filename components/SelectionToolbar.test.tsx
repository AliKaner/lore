import { beforeEach, describe, expect, test, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import SelectionToolbar from "@/components/SelectionToolbar";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import { api } from "@/convex/_generated/api";
import { MARK_COLORS } from "@/convex/markColors";

function setup(props: Partial<Parameters<typeof SelectionToolbar>[0]> = {}) {
  const handlers = { onColor: vi.fn(), onUnderline: vi.fn(), onPostit: vi.fn(), onCard: vi.fn() };
  const view = renderApp(
    <SelectionToolbar
      anchor={{ top: { x: 100, y: 100 }, bottom: { x: 100, y: 120 } }}
      touch={false}
      color={MARK_COLORS[0]}
      underlined={false}
      tooLong={false}
      {...handlers}
      {...props}
    />,
  );
  return { ...view, ...handlers };
}

describe("SelectionToolbar", () => {
  beforeEach(() => fake.query(api.plus.mine, { isPlus: true }));

  test("a Plus colour is locked to everyone else", async () => {
    fake.query(api.plus.mine, { isPlus: false });
    const { user, onColor } = setup();
    await user.click(screen.getByRole("radio", { name: "Mercan · Plus" }));
    expect(onColor).not.toHaveBeenCalled();
    await user.click(screen.getByRole("radio", { name: "Safir" }));
    expect(onColor).toHaveBeenCalledWith("sapphire");
  });

  test("each tool reports its own action", async () => {
    const { user, onUnderline, onPostit, onCard } = setup();
    await user.click(screen.getByRole("button", { name: "Altını çiz" }));
    await user.click(screen.getByRole("button", { name: "Post-it bırak" }));
    await user.click(screen.getByRole("button", { name: "Alıntı kartı" }));
    expect([onUnderline, onPostit, onCard].map((fn) => fn.mock.calls.length)).toEqual([1, 1, 1]);
  });

  test("an already underlined selection offers to remove the line instead", () => {
    setup({ underlined: true });
    expect(screen.getByRole("button", { name: /Çizgiyi kaldır/ })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Altını çiz/ })).not.toBeInTheDocument();
  });

  test("a selection over the limit cannot be underlined or posted, and says why, but can still be removed or carded", () => {
    const view = setup({ tooLong: true });
    expect(screen.getByRole("button", { name: "Altını çiz" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Post-it bırak" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Altını çiz" })).toHaveAttribute("title", "Seçim en fazla 400 karakter olabilir.");
    expect(screen.getByRole("button", { name: "Alıntı kartı" })).toBeEnabled();
    view.unmount();
    setup({ underlined: true, tooLong: true });
    expect(screen.getByRole("button", { name: /Çizgiyi kaldır/ })).toBeEnabled();
  });

  test("the colour dots offer every mark colour, show the current one, and report a change", async () => {
    const { user, onColor } = setup({ color: MARK_COLORS[1] });
    const dots = screen.getAllByRole("radio");
    expect(dots).toHaveLength(MARK_COLORS.length);
    expect(dots.filter((dot) => dot.getAttribute("aria-checked") === "true")).toHaveLength(1);
    expect(dots[1]).toBeChecked();
    await user.click(dots[2]);
    expect(onColor).toHaveBeenCalledWith(MARK_COLORS[2]);
  });

  test("pressing a tool keeps the text selection (mousedown is cancelled)", () => {
    setup();
    const toolbar = screen.getByRole("toolbar", { name: "Seçili metin için" });
    expect(fireEvent.mouseDown(toolbar)).toBe(false);
  });

  test("the spelling button appears only when asked for, and reports itself", async () => {
    const view = setup();
    expect(screen.queryByRole("button", { name: "Yazım hatası bildir" })).not.toBeInTheDocument();
    view.unmount();
    const onTypo = vi.fn();
    const { user } = setup({ onTypo });
    await user.click(screen.getByRole("button", { name: "Yazım hatası bildir" }));
    expect(onTypo).toHaveBeenCalledTimes(1);
  });

  test("a selection over the limit cannot be reported, and says why", () => {
    setup({ onTypo: vi.fn(), tooLong: true });
    const button = screen.getByRole("button", { name: "Yazım hatası bildir" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("title", "Seçim en fazla 400 karakter olabilir.");
  });
});
