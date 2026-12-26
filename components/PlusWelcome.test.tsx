import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import PlusWelcome from "@/components/PlusWelcome";
import { api } from "@/convex/_generated/api";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

describe("PlusWelcome", () => {
  test("says nothing to someone already welcomed or without Plus", () => {
    fake.query(api.plus.mine, { isPlus: false, welcome: false });
    renderApp(<PlusWelcome />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test("congratulates once, and closing saves that it was seen", () => {
    fake.query(api.plus.mine, { isPlus: true, welcome: true });
    fake.handle(api.plus.welcomed, () => null);
    renderApp(<PlusWelcome />);
    fireEvent.click(screen.getByRole("button", { name: "Hadi yazalım" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(fake.called(api.plus.welcomed)).toHaveLength(1);
  });
});
