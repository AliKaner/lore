import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import ToastProvider, { toastErrorMessage, useToast } from "@/components/Toaster";
import { renderApp } from "@/components/testing/render";

function Trigger({ message, tone }: { message: string; tone?: "error" | "success" }) {
  const show = useToast();
  return (
    <button type="button" onClick={() => show(message, tone)}>
      go
    </button>
  );
}

describe("Toaster", () => {
  test("a message appears as an alert and disappears after four seconds", async () => {
    const { user, advance } = renderApp(<Trigger message="Kaydedildi." tone="success" />, { fakeTimers: true });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "go" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Kaydedildi.");
    advance(3999);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    advance(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  test("several messages stack, each expiring on its own", async () => {
    const { user, advance } = renderApp(<Trigger message="Bir" />, { fakeTimers: true });
    await user.click(screen.getByRole("button", { name: "go" }));
    advance(2000);
    await user.click(screen.getByRole("button", { name: "go" }));
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    advance(2000);
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });

  test("messages are translated when shown, server errors included", async () => {
    const { user } = renderApp(
      <Trigger message={"[CONVEX M(x)] Server Error\nUncaught Error: Bu yazı bulunamadı"} />,
      { locale: "en" },
    );
    await user.click(screen.getByRole("button", { name: "go" }));
    expect(screen.getByRole("alert")).not.toHaveTextContent("Uncaught");
    expect(screen.getByRole("alert")).not.toHaveTextContent("bulunamadı");
  });

  test("useToast outside the provider fails loudly instead of swallowing messages", () => {
    expect(() => render(<Trigger message="x" />)).toThrow(/ToastProvider/);
    // The provider alone (no i18n) is also not enough: it needs the language.
    expect(() => render(<ToastProvider>x</ToastProvider>)).toThrow();
  });
});

describe("toastErrorMessage", () => {
  test("uses an Error's message, and a generic one for anything else", () => {
    expect(toastErrorMessage(new Error("boom"))).toBe("boom");
    expect(toastErrorMessage("boom")).toBe("Bir şeyler ters gitti.");
    expect(toastErrorMessage(null)).toBe("Bir şeyler ters gitti.");
  });
});
