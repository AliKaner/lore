import { describe, expect, test, vi } from "vitest";
import { openList, optionsOf, pick } from "@/components/testing/select";
import { screen, within } from "@testing-library/react";
import FontSelect from "@/components/FontSelect";
import EditorialSettings from "@/components/EditorialSettings";
import { renderApp } from "@/components/testing/render";
import { FONTS } from "@/lib/fonts";

const titleOnly = FONTS.filter((font) => "titleOnly" in font);
const optionValues = (list: HTMLElement) => optionsOf(list).map((option) => option.getAttribute("data-value"));

describe("FontSelect", () => {
  test("a body font list hides the title-only faces", async () => {
    const { user } = renderApp(<FontSelect value="literata" onChange={vi.fn()} ariaLabel="Font" className="" />);
    const values = optionValues(await openList(user, "Font"));
    for (const font of titleOnly) expect(values).not.toContain(font.id);
    expect(values).toContain("garamond");
  });

  test("a title list offers every face and marks the title-only ones", async () => {
    const { user } = renderApp(<FontSelect forTitle value="literata" onChange={vi.fn()} ariaLabel="Font" className="" />);
    const select = await openList(user, "Font");
    expect(optionValues(select)).toHaveLength(FONTS.length);
    expect(within(select).getByRole("option", { name: /Pinyon Script · yalnızca başlık/, hidden: true })).toBeInTheDocument();
    expect(within(select).getByRole("option", { name: "Garamond", hidden: true })).toBeInTheDocument();
  });

  test("a title-only face already in use stays visible in a body list, so the select never shows a blank", () => {
    renderApp(<FontSelect value="pinyon" onChange={vi.fn()} ariaLabel="Font" className="" />);
    expect(screen.getByRole("combobox", { name: "Font" })).toHaveValue("pinyon");
  });

  test("choosing reports the font id", async () => {
    const onChange = vi.fn();
    const { user } = renderApp(<FontSelect value="literata" onChange={onChange} ariaLabel="Font" className="" />);
    await pick(user, "Font", "garamond");
    expect(onChange).toHaveBeenCalledWith("garamond");
  });
});

describe("EditorialSettings", () => {
  test("body font never lists title-only faces; the heading font does; changes persist on the device", async () => {
    const { user } = renderApp(<EditorialSettings />);
    await user.click(screen.getByRole("button", { name: "Editoryal ayarlar" }));
    const body = optionValues(await openList(user, "Metin fontu"));
    await user.keyboard("{Escape}");
    const heading = optionValues(await openList(user, "Bölüm başlığı fontu"));
    await user.keyboard("{Escape}");
    for (const font of titleOnly) {
      expect(body).not.toContain(font.id);
      expect(heading).toContain(font.id);
    }
    await pick(user, "Bölüm başlığı fontu", "pinyon");
    expect(JSON.parse(window.localStorage.getItem("booktion:editoryal") ?? window.localStorage.getItem(window.localStorage.key(0) ?? "") ?? "{}")).toMatchObject({ titleFont: "pinyon" });
  });
});
