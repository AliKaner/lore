import { describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import ForgotPasswordForm from "@/components/ForgotPasswordForm";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const NEUTRAL =
  "Hesabın doğrulanmış bir kurtarma e-postası varsa, şifre sıfırlama bağlantısını gönderdik. Birkaç dakika içinde gelen kutunu (ve spam klasörünü) kontrol et.";

describe("ForgotPasswordForm", () => {
  test("a name or address is sent to requestReset and the neutral answer replaces the form", async () => {
    fake.handle(api.recovery.requestReset, () => ({ ok: true }));
    const { user } = renderApp(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText("Kullanıcı adın ya da e-posta adresin"), "  selin@example.com ");
    await user.click(screen.getByRole("button", { name: "Sıfırlama bağlantısı gönder" }));
    expect(fake.called(api.recovery.requestReset).map((c) => c.args)).toEqual([{ identifier: "selin@example.com" }]);
    expect(await screen.findByRole("status")).toHaveTextContent(NEUTRAL);
    expect(screen.queryByLabelText("Kullanıcı adın ya da e-posta adresin")).toBeNull();
    expect(screen.getAllByRole("link", { name: "Girişe dön" })[0]).toHaveAttribute("href", "/sign-in");
  });

  test("the answer is the same word for word whoever the input is", async () => {
    fake.handle(api.recovery.requestReset, () => ({ ok: true }));
    const texts: string[] = [];
    for (const typed of ["selin", "@kimse-yok", "yok@example.com"]) {
      const { user, unmount } = renderApp(<ForgotPasswordForm />);
      await user.type(screen.getByLabelText("Kullanıcı adın ya da e-posta adresin"), typed);
      await user.click(screen.getByRole("button", { name: "Sıfırlama bağlantısı gönder" }));
      texts.push((await screen.findByRole("status")).textContent ?? "");
      unmount();
    }
    expect(new Set(texts)).toEqual(new Set([NEUTRAL]));
  });

  test("an empty field asks for a name and sends nothing", async () => {
    const { user } = renderApp(<ForgotPasswordForm />);
    await user.click(screen.getByRole("button", { name: "Sıfırlama bağlantısı gönder" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Kullanıcı adını ya da e-posta adresini yaz.");
    expect(fake.called(api.recovery.requestReset)).toHaveLength(0);
  });

  test("a rate limit is shown as an alert and the form stays", async () => {
    fake.handle(api.recovery.requestReset, () => ({ ok: false, userError: { error: "RATE_LIMITED", retryAfterMs: 60_000 } }));
    const { user } = renderApp(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText("Kullanıcı adın ya da e-posta adresin"), "selin");
    await user.click(screen.getByRole("button", { name: "Sıfırlama bağlantısı gönder" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Çok fazla deneme yaptın.");
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByLabelText("Kullanıcı adın ya da e-posta adresin")).toHaveAttribute("aria-invalid", "true");
  });

  test("a thrown failure is toasted and the form stays", async () => {
    fake.handle(api.recovery.requestReset, () => {
      throw new Error("Ağ yok.");
    });
    const { user } = renderApp(<ForgotPasswordForm />);
    await user.type(screen.getByLabelText("Kullanıcı adın ya da e-posta adresin"), "selin");
    await user.click(screen.getByRole("button", { name: "Sıfırlama bağlantısı gönder" }));
    expect(await screen.findByText("Ağ yok.")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  test("with a recovery code: name, code and new password go to resetPasswordWithCode", async () => {
    fake.handle(api.recovery.resetPasswordWithCode, () => ({ ok: true }));
    const { user } = renderApp(<ForgotPasswordForm />);
    await user.click(screen.getByRole("button", { name: "Kurtarma kodum var" }));
    await user.type(screen.getByLabelText("Kullanıcı adı"), "selin");
    await user.type(screen.getByLabelText("Kurtarma kodu"), "ABCDE-FGHJK");
    const password = screen.getByLabelText("Yeni şifre");
    expect(password).toHaveAttribute("autocomplete", "new-password");
    await user.type(password, "yepyeni-sifre-42");
    await user.click(screen.getByRole("button", { name: "Şifreyi sıfırla" }));
    expect(fake.called(api.recovery.resetPasswordWithCode).map((c) => c.args)).toEqual([
      { username: "selin", code: "ABCDE-FGHJK", newPassword: "yepyeni-sifre-42" },
    ]);
    expect(await screen.findByRole("status")).toHaveTextContent("Şifren değişti.");
  });

  test("a wrong code gets one generic message, and a short password its rule", async () => {
    fake.handle(api.recovery.resetPasswordWithCode, (args) =>
      args.newPassword === "kisa"
        ? { ok: false, userError: { error: "PASSWORD_TOO_SHORT", minimumLength: 10 } }
        : { ok: false, userError: { error: "INVALID_CODE" } },
    );
    const { user } = renderApp(<ForgotPasswordForm />);
    await user.click(screen.getByRole("button", { name: "Kurtarma kodum var" }));
    await user.type(screen.getByLabelText("Kullanıcı adı"), "selin");
    await user.type(screen.getByLabelText("Kurtarma kodu"), "AAAAA-BBBBB");
    await user.type(screen.getByLabelText("Yeni şifre"), "yepyeni-sifre-42");
    await user.click(screen.getByRole("button", { name: "Şifreyi sıfırla" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Kullanıcı adı ya da kurtarma kodu geçersiz.");

    await user.clear(screen.getByLabelText("Yeni şifre"));
    await user.type(screen.getByLabelText("Yeni şifre"), "kisa");
    await user.click(screen.getByRole("button", { name: "Şifreyi sıfırla" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Şifre en az 10 karakter olmalı.");
  });

  test("switching back to the link form clears the error", async () => {
    const { user } = renderApp(<ForgotPasswordForm />);
    await user.click(screen.getByRole("button", { name: "Sıfırlama bağlantısı gönder" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Kurtarma kodum var" }));
    expect(screen.queryByRole("alert")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Bunun yerine e-posta ile bağlantı iste" }));
    expect(screen.getByLabelText("Kullanıcı adın ya da e-posta adresin")).toBeInTheDocument();
  });
});
