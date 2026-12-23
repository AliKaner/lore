import { beforeEach, describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import GiftCodeBox from "./GiftCodeBox";

beforeEach(() => {
  fake.setAuth({ isAuthenticated: true });
});

describe("GiftCodeBox", () => {
  test("sends the code as typed and says Plus is open", async () => {
    fake.handle(api.giftCodes.redeem, () => ({ ok: true, until: null }));
    const { user } = renderApp(<GiftCodeBox signedIn />);
    await user.type(screen.getByLabelText("Hediye kodu"), "book-7k2m-qx9p");
    await user.click(screen.getByRole("button", { name: "Kodu kullan" }));
    expect(fake.called(api.giftCodes.redeem)).toMatchObject([{ args: { code: "book-7k2m-qx9p" } }]);
    expect(await screen.findByText("Plus açıldı. Hoş geldin!")).toBeInTheDocument();
  });

  test("a code that does not work says why, in words", async () => {
    fake.handle(api.giftCodes.redeem, () => ({ ok: false, reason: "used" }));
    const { user } = renderApp(<GiftCodeBox signedIn />);
    await user.type(screen.getByLabelText("Hediye kodu"), "BOOK-AAAA-AAAA");
    await user.click(screen.getByRole("button", { name: "Kodu kullan" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bu kodun kullanım hakkı bitmiş.");
  });

  test("nothing is sent while the box is empty", () => {
    renderApp(<GiftCodeBox signedIn />);
    expect(screen.getByRole("button", { name: "Kodu kullan" })).toBeDisabled();
  });

  test("a code from the link fills the box; signed out, the button goes to sign-in and comes back with the code", () => {
    renderApp(<GiftCodeBox signedIn={false} initialCode="BOOK-7K2M-QX9P" />);
    expect(screen.getByLabelText("Hediye kodu")).toHaveValue("BOOK-7K2M-QX9P");
    expect(screen.getByRole("link", { name: "Giriş yap ve kodu kullan" })).toHaveAttribute(
      "href",
      "/sign-in?next=%2Fmembership%3Fcode%3DBOOK-7K2M-QX9P",
    );
  });
});
