import { describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import RecoveryEmail from "@/components/RecoveryEmail";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

type Status = { configured: boolean; email: string | null; pending: { email: string; expiresAt: number } | null; codes: number };
const status = (over: Partial<Status> = {}): Status => ({ configured: true, email: null, pending: null, codes: 0, ...over });

describe("RecoveryEmail", () => {
  test("with nothing on file it offers to add an address", () => {
    fake.query(api.recovery.status, status());
    renderApp(<RecoveryEmail />);
    expect(screen.getByText("Henüz bir kurtarma e-postası eklemedin.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Kod gönder" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Kurtarma e-postasını kaldır" })).toBeNull();
  });

  test("shows nothing while loading or signed out, and a note when recovery is off", () => {
    fake.query(api.recovery.status, undefined);
    const first = renderApp(<RecoveryEmail />);
    expect(first.container.querySelector("form")).toBeNull();
    expect(screen.queryByTestId("recovery-email-status")).toBeNull();
    first.unmount();
    fake.query(api.recovery.status, status({ configured: false }));
    renderApp(<RecoveryEmail />);
    expect(screen.getByText("Kurtarma e-postası bu sunucuda şu an kapalı.")).toBeInTheDocument();
    expect(screen.queryByLabelText("E-posta adresi")).toBeNull();
  });

  test("adding sends the address and the password, then says a code went out if it can", async () => {
    fake.query(api.recovery.status, status());
    fake.handle(api.recovery.addEmail, () => ({ ok: true }));
    const { user } = renderApp(<RecoveryEmail />);
    await user.type(screen.getByLabelText("E-posta adresi"), " selin@example.com ");
    const password = screen.getByLabelText("Şu anki şifren");
    expect(password).toHaveAttribute("autocomplete", "current-password");
    await user.type(password, "gizli-sifre-42");
    await user.click(screen.getByRole("button", { name: "Kod gönder" }));
    expect(fake.called(api.recovery.addEmail).map((c) => c.args)).toEqual([{ email: "selin@example.com", password: "gizli-sifre-42" }]);
    expect(await screen.findByRole("status")).toHaveTextContent("Adres kullanılabiliyorsa bir kod gönderdik.");
    expect(screen.getByLabelText("Şu anki şifren")).toHaveValue("");
  });

  test("a wrong password and an invalid address are reported inline", async () => {
    fake.query(api.recovery.status, status());
    fake.handle(api.recovery.addEmail, (args) =>
      args.email === "bozuk" ? { ok: false, userError: { error: "INVALID_EMAIL" } } : { ok: false, userError: { error: "INVALID_CREDENTIALS" } },
    );
    const { user } = renderApp(<RecoveryEmail />);
    await user.type(screen.getByLabelText("E-posta adresi"), "bozuk");
    await user.type(screen.getByLabelText("Şu anki şifren"), "x");
    await user.click(screen.getByRole("button", { name: "Kod gönder" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Bu e-posta adresi geçerli görünmüyor.");
    await user.clear(screen.getByLabelText("E-posta adresi"));
    await user.type(screen.getByLabelText("E-posta adresi"), "selin@example.com");
    await user.click(screen.getByRole("button", { name: "Kod gönder" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Şu anki şifren yanlış.");
  });

  test("a pending address shows the code box with the time left, and the code is verified", async () => {
    fake.query(api.recovery.status, status({ pending: { email: "s***@example.com", expiresAt: Date.now() + 10 * 60_000 } }));
    fake.handle(api.recovery.verifyEmail, () => ({ ok: true }));
    const { user } = renderApp(<RecoveryEmail />);
    expect(screen.getByText(/s\*\*\*@example\.com adresine bir kod gönderdik/)).toHaveTextContent(/yaklaşık (10|11) dakika/);
    await user.type(screen.getByLabelText("Doğrulama kodu"), "abcdef-ghjklm-npqrst-uvwxyz");
    await user.click(screen.getByRole("button", { name: "Doğrula" }));
    expect(fake.called(api.recovery.verifyEmail).map((c) => c.args)).toEqual([{ code: "abcdef-ghjklm-npqrst-uvwxyz" }]);
    expect(await screen.findByText("Kurtarma e-postan doğrulandı.")).toBeInTheDocument();
  });

  test("a wrong code is an alert; an expired pending address is hidden", async () => {
    fake.query(api.recovery.status, status({ pending: { email: "s***@example.com", expiresAt: Date.now() + 5 * 60_000 } }));
    fake.handle(api.recovery.verifyEmail, () => ({ ok: false, userError: { error: "INVALID_CODE" } }));
    const { user, unmount } = renderApp(<RecoveryEmail />);
    await user.type(screen.getByLabelText("Doğrulama kodu"), "yanlis");
    await user.click(screen.getByRole("button", { name: "Doğrula" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Kod geçersiz ya da süresi dolmuş.");
    unmount();

    fake.query(api.recovery.status, status({ pending: { email: "s***@example.com", expiresAt: Date.now() - 120_000 } }));
    renderApp(<RecoveryEmail />);
    expect(screen.queryByLabelText("Doğrulama kodu")).toBeNull();
  });

  test("a verified address is shown masked and can be changed with the password", async () => {
    fake.query(api.recovery.status, status({ email: "s***@example.com" }));
    fake.handle(api.recovery.addEmail, () => ({ ok: true }));
    const { user } = renderApp(<RecoveryEmail />);
    expect(screen.getByTestId("recovery-email-status")).toHaveTextContent("Doğrulanmış kurtarma e-postan: s***@example.com");
    await user.type(screen.getByLabelText("E-posta adresi"), "yeni@example.com");
    await user.type(screen.getByLabelText("Şu anki şifren"), "gizli-sifre-42");
    await user.click(screen.getByRole("button", { name: "Adresi değiştir" }));
    expect(fake.called(api.recovery.addEmail).map((c) => c.args)).toEqual([{ email: "yeni@example.com", password: "gizli-sifre-42" }]);
  });

  test("removing asks for the password and one more click", async () => {
    fake.query(api.recovery.status, status({ email: "s***@example.com" }));
    fake.handle(api.recovery.removeRecoveryEmail, () => ({ ok: true }));
    const { user } = renderApp(<RecoveryEmail />);
    await user.click(screen.getByRole("button", { name: "Kurtarma e-postasını kaldır" }));
    expect(fake.called(api.recovery.removeRecoveryEmail)).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Evet, kaldır" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Şu anki şifreni yaz.");
    const removeForm = screen.getByRole("form", { name: "Kurtarma e-postasını kaldır" });
    await user.type(removeForm.querySelector("input[type=password]")!, "gizli-sifre-42");
    await user.click(screen.getByRole("button", { name: "Evet, kaldır" }));
    expect(fake.called(api.recovery.removeRecoveryEmail).map((c) => c.args)).toEqual([{ password: "gizli-sifre-42" }]);
    expect(await screen.findByText("Kurtarma e-postası kaldırıldı.")).toBeInTheDocument();
  });

  test("backing out of removing sends nothing", async () => {
    fake.query(api.recovery.status, status({ email: "s***@example.com" }));
    const { user } = renderApp(<RecoveryEmail />);
    await user.click(screen.getByRole("button", { name: "Kurtarma e-postasını kaldır" }));
    await user.click(screen.getByRole("button", { name: "Vazgeç" }));
    expect(screen.queryByRole("button", { name: "Evet, kaldır" })).toBeNull();
    expect(fake.called(api.recovery.removeRecoveryEmail)).toHaveLength(0);
  });
});
