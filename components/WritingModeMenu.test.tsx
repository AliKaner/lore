import { beforeEach, describe, expect, test, vi } from "vitest";
import { screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import WritingModeMenu from "@/components/WritingModeMenu";
import { fake } from "@/components/testing/convex";
import { router } from "@/components/testing/router";
import { renderApp } from "@/components/testing/render";
import type { WritingModes } from "@/lib/writingModes";

vi.mock("@/lib/typingSounds", () => ({ playKey: vi.fn(), preloadSound: vi.fn() }));

const base: WritingModes = { typewriter: false, focus: false, sound: "none", volume: 0.6, complete: true, spell: true, poetry: true, arcade: false, editorial: false, zen: false, stage: "night", stageMinutes: 15 };

async function open(modes: Partial<WritingModes> = {}, plus = false) {
  fake.query(api.plus.mine, { isPlus: plus });
  const onChange = vi.fn();
  const view = renderApp(<WritingModeMenu modes={{ ...base, ...modes }} onChange={onChange} />);
  await view.user.click(screen.getByRole("button", { name: "Yazma modu" }));
  return { ...view, onChange };
}

beforeEach(() => vi.useRealTimers());

describe("primary writing mode", () => {
  test("picking one turns every other primary mode off in the same patch", async () => {
    const { user, onChange } = await open({ typewriter: true });
    await user.selectOptions(screen.getByRole("combobox", { name: "Ana yazma modu" }), "zen");
    expect(onChange).toHaveBeenCalledWith({ typewriter: false, focus: false, arcade: false, editorial: false, zen: true });
  });

  test("choosing 'none' clears them all", async () => {
    const { user, onChange } = await open({ focus: true });
    await user.selectOptions(screen.getByRole("combobox", { name: "Ana yazma modu" }), "none");
    expect(onChange).toHaveBeenCalledWith({ typewriter: false, focus: false, arcade: false, editorial: false, zen: false });
  });

  test("reflects the mode that is on", async () => {
    await open({ arcade: true });
    expect(screen.getByRole("combobox", { name: "Ana yazma modu" })).toHaveValue("arcade");
  });
});

describe("assistants", () => {
  test("each switch flips only its own setting", async () => {
    const { user, onChange } = await open();
    await user.click(screen.getByRole("switch", { name: /Kelime tamamlama/ }));
    await user.click(screen.getByRole("switch", { name: /Yazım denetimi/ }));
    expect(onChange.mock.calls).toEqual([[{ complete: false }], [{ spell: false }]]);
  });
});

describe("typing sound", () => {
  test("a free sound is applied", async () => {
    const { user, onChange } = await open();
    await user.selectOptions(screen.getByRole("combobox", { name: "Yazma sesi" }), "kalem");
    expect(onChange).toHaveBeenCalledWith({ sound: "kalem" });
    expect(router.push).not.toHaveBeenCalled();
  });

  test("a Plus sound sends a non-member to the membership page and changes nothing", async () => {
    const { user, onChange } = await open();
    await user.selectOptions(screen.getByRole("combobox", { name: "Yazma sesi" }), "piyano");
    expect(router.push).toHaveBeenCalledWith("/membership?for=sound");
    expect(onChange).not.toHaveBeenCalled();
  });

  test("a Plus member gets the Plus sound", async () => {
    const { user, onChange } = await open({}, true);
    await user.selectOptions(screen.getByRole("combobox", { name: "Yazma sesi" }), "piyano");
    expect(onChange).toHaveBeenCalledWith({ sound: "piyano" });
    expect(router.push).not.toHaveBeenCalled();
  });

  test("the volume slider only shows while a sound is on", async () => {
    const first = await open();
    expect(screen.queryByRole("slider", { name: "Ses düzeyi" })).not.toBeInTheDocument();
    first.unmount();
    await open({ sound: "kalem" });
    expect(screen.getByRole("slider", { name: "Ses düzeyi" })).toBeInTheDocument();
  });
});

describe("popup", () => {
  test("Escape closes it", async () => {
    const { user } = await open();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
