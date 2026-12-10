import { describe, expect, test, vi } from "vitest";
import { screen } from "@testing-library/react";
import TypoPopover from "@/components/TypoPopover";
import { renderApp } from "@/components/testing/render";

function setup(props: Partial<Parameters<typeof TypoPopover>[0]> = {}) {
  const onSend = vi.fn();
  const onClose = vi.fn();
  const view = renderApp(<TypoPopover quote="yanlız" busy={false} onSend={onSend} onClose={onClose} {...props} />);
  return { ...view, onSend, onClose };
}

const input = () => screen.getByRole("textbox", { name: "Doğru yazım" }) as HTMLInputElement;
const send = () => screen.getByRole("button", { name: "Gönder" });

describe("TypoPopover", () => {
  test("shows the words, with the spelling field prefilled and selected", () => {
    setup();
    expect(screen.getByText("yanlız")).toBeInTheDocument();
    expect(input()).toHaveValue("yanlız");
    expect(input().selectionStart).toBe(0);
    expect(input().selectionEnd).toBe("yanlız".length);
    expect(input()).toHaveFocus();
  });

  test("Send waits for a spelling that is not empty and differs from the words", async () => {
    const { user } = setup();
    expect(send()).toBeDisabled();
    await user.clear(input());
    expect(send()).toBeDisabled();
    await user.type(input(), "  yanlız ");
    expect(send()).toBeDisabled();
    await user.clear(input());
    await user.type(input(), "yalnız");
    expect(send()).toBeEnabled();
  });

  test("sends the trimmed spelling, with the note only if there is one", async () => {
    const { user, onSend } = setup();
    await user.keyboard("  yalnız ");
    await user.click(send());
    expect(onSend).toHaveBeenLastCalledWith({ suggestion: "yalnız", comment: undefined });
    await user.type(screen.getByPlaceholderText("İstersen kısa bir not ekle…"), " TDK böyle yazıyor ");
    await user.click(send());
    expect(onSend).toHaveBeenLastCalledWith({ suggestion: "yalnız", comment: "TDK böyle yazıyor" });
  });

  test("Ctrl+Enter sends too", async () => {
    const { user, onSend } = setup();
    await user.keyboard("yalnız{Control>}{Enter}{/Control}");
    expect(onSend).toHaveBeenCalledWith({ suggestion: "yalnız", comment: undefined });
  });

  test("Escape and Vazgeç close without sending", async () => {
    const { user, onSend, onClose } = setup();
    await user.keyboard("yalnız{Escape}");
    await user.click(screen.getByRole("button", { name: "Vazgeç" }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onSend).not.toHaveBeenCalled();
  });

  test("while sending nothing can be sent again", async () => {
    const { user, onSend } = setup({ busy: true });
    await user.keyboard("yalnız{Control>}{Enter}{/Control}");
    expect(send()).toBeDisabled();
    expect(onSend).not.toHaveBeenCalled();
  });

  test("words over 400 characters say so and cannot be sent", async () => {
    const { user, onSend } = setup({ quote: "a".repeat(401) });
    expect(screen.getByText("Seçim en fazla 400 karakter olabilir.")).toBeInTheDocument();
    await user.keyboard("b{Control>}{Enter}{/Control}");
    expect(send()).toBeDisabled();
    expect(onSend).not.toHaveBeenCalled();
  });
});
