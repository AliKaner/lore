import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import RecoveryCodes from "@/components/RecoveryCodes";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const CODES = ["AAAAA-BBBBB", "CCCCC-DDDDD", "EEEEE-FFFFF", "GGGGG-HHHHH", "JJJJJ-KKKKK", "LLLLL-MMMMM", "NNNNN-PPPPP", "QQQQQ-RRRRR"];

function status(codes: number, configured = true) {
  fake.query(api.recovery.status, { configured, email: null, pending: null, codes });
}

describe("RecoveryCodes", () => {
  test("shows how many codes are left and offers to create the first set", () => {
    status(0);
    renderApp(<RecoveryCodes />);
    expect(screen.getByTestId("recovery-codes-left")).toHaveTextContent("0 kod kaldı");
    expect(screen.getByRole("button", { name: "Kodları oluştur" })).toBeInTheDocument();
  });

  test("with codes left the button says regenerate and warns the old ones stop working", () => {
    status(5);
    renderApp(<RecoveryCodes />);
    expect(screen.getByTestId("recovery-codes-left")).toHaveTextContent("5 kod kaldı");
    expect(screen.getByRole("button", { name: "Yeniden oluştur" })).toBeInTheDocument();
    expect(screen.getByText("Yeniden oluşturursan eski kodların hepsi geçersiz olur.")).toBeInTheDocument();
  });

  test("the count is plural-aware in English", () => {
    status(1);
    renderApp(<RecoveryCodes />, { locale: "en" });
    expect(screen.getByTestId("recovery-codes-left")).toHaveTextContent("1 code left");
  });

  test("recovery switched off: a note, no controls", () => {
    status(0, false);
    renderApp(<RecoveryCodes />);
    expect(screen.getByText("Kurtarma kodları bu sunucuda şu an kapalı.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Şu anki şifren")).toBeNull();
  });

  test("a wrong password is an alert and no codes appear", async () => {
    status(0);
    fake.handle(api.recovery.regenerateCodes, () => ({ ok: false, userError: { error: "INVALID_CREDENTIALS" } }));
    const { user } = renderApp(<RecoveryCodes />);
    await user.type(screen.getByLabelText("Şu anki şifren"), "yanlis");
    await user.click(screen.getByRole("button", { name: "Kodları oluştur" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Şu anki şifren yanlış.");
    expect(screen.queryByTestId("recovery-codes")).toBeNull();
  });

  describe("a new set", () => {
    const createObjectURL = vi.fn(() => "blob:codes");
    const revokeObjectURL = vi.fn();

    beforeEach(() => {
      createObjectURL.mockClear();
      revokeObjectURL.mockClear();
      Object.assign(URL, { createObjectURL, revokeObjectURL });
    });
    afterEach(() => vi.restoreAllMocks());

    async function generate() {
      status(0);
      fake.handle(api.recovery.regenerateCodes, () => ({ ok: true, codes: CODES }));
      const view = renderApp(<RecoveryCodes />);
      await view.user.type(screen.getByLabelText("Şu anki şifren"), "gizli-sifre-42");
      await view.user.click(screen.getByRole("button", { name: "Kodları oluştur" }));
      return view;
    }

    test("is shown once, with a warning and how many will remain, and is gone when dismissed", async () => {
      const { user } = await generate();
      expect(fake.called(api.recovery.regenerateCodes).map((c) => c.args)).toEqual([{ password: "gizli-sifre-42" }]);
      const list = await screen.findByTestId("recovery-codes");
      expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(CODES);
      expect(screen.getByRole("alert")).toHaveTextContent("Bu kodlar bir daha gösterilmeyecek.");
      expect(screen.getByText("Bu pencereyi kapattığında 8 kod kalacak ve bir daha gösterilmeyecek.")).toBeInTheDocument();
      expect(screen.queryByLabelText("Şu anki şifren")).toBeNull();

      await user.click(screen.getByRole("button", { name: "Kaydettim, kapat" }));
      expect(screen.queryByTestId("recovery-codes")).toBeNull();
      expect(screen.queryByText(CODES[0])).toBeNull();
    });

    test("copy puts every code on the clipboard, one per line", async () => {
      const { user } = await generate();
      await screen.findByTestId("recovery-codes");
      await user.click(screen.getByRole("button", { name: "Kopyala" }));
      expect(await navigator.clipboard.readText()).toBe(CODES.join("\n"));
      expect(screen.getByRole("button", { name: "Kopyalandı" })).toBeInTheDocument();
    });

    test("download saves booktions-recovery-codes.txt with a header, the date and the codes", async () => {
      const { user } = await generate();
      await screen.findByTestId("recovery-codes");
      const clicked: { download: string; href: string }[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push({ download: this.download, href: this.href });
      });
      await user.click(screen.getByRole("button", { name: "Dosya olarak indir (.txt)" }));
      expect(clicked).toEqual([{ download: "booktions-recovery-codes.txt", href: "blob:codes" }]);
      const blob = createObjectURL.mock.calls[0] as unknown as [Blob];
      const text = await blob[0].text();
      expect(text.split("\n")[0]).toBe("Booktions kurtarma kodları");
      expect(text.split("\n")[1]).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
      for (const code of CODES) expect(text).toContain(code);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:codes");
    });
  });
});
