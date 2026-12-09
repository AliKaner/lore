import { describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import SoonBadge from "@/components/SoonBadge";
import AiImageButton from "@/components/AiImageButton";
import { renderApp } from "@/components/testing/render";
import { AI_IMAGE_TEXT, type AiImageSubject } from "@/lib/aiImage";

describe("SoonBadge", () => {
  test("says 'Yakında' in Turkish and 'Soon' in English", () => {
    const tr = renderApp(<SoonBadge />);
    expect(screen.getByText("Yakında")).toBeInTheDocument();
    tr.unmount();
    renderApp(<SoonBadge />, { locale: "en" });
    expect(screen.getByText("Soon")).toBeInTheDocument();
  });
});

describe("AiImageButton", () => {
  const subjects = Object.keys(AI_IMAGE_TEXT) as AiImageSubject[];

  test.each(subjects)("%s: is disabled, labelled Soon, and has no way to be pressed", (subject) => {
    renderApp(<AiImageButton subject={subject} />);
    const button = screen.getByRole("button");
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByText("Yakında")).toBeInTheDocument();
  });

  test("the icon variant keeps its label as the accessible name; the others show it as text", () => {
    const first = renderApp(<AiImageButton subject={subjectsFirst()} variant="icon" />);
    const name = screen.getByRole("button").getAttribute("aria-label");
    expect(name).toBeTruthy();
    expect(screen.getByRole("button")).toHaveTextContent("");
    first.unmount();
    renderApp(<AiImageButton subject={subjectsFirst()} />);
    expect(screen.getByRole("button", { name: new RegExp(name!) })).toBeInTheDocument();
  });

  test("a click does nothing and the hint is the tooltip", async () => {
    const { user, container } = renderApp(<AiImageButton subject={subjectsFirst()} />);
    await user.click(screen.getByRole("button"));
    expect(container.querySelector("[title]")).toHaveAttribute("title", AI_IMAGE_TEXT[subjectsFirst()].hint);
  });

  test("English translations exist for every subject's label (no Turkish leaks in English)", () => {
    for (const subject of subjects) {
      const view = renderApp(<AiImageButton subject={subject} variant="icon" />, { locale: "en" });
      expect(screen.getByRole("button").getAttribute("aria-label")).not.toBe(AI_IMAGE_TEXT[subject].label);
      view.unmount();
    }
  });
});

function subjectsFirst() {
  return Object.keys(AI_IMAGE_TEXT)[0] as AiImageSubject;
}
