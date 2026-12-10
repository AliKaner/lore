import { beforeEach, describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { api } from "@/convex/_generated/api";
import ResetPasswordForm from "@/components/ResetPasswordForm";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import { navigation } from "@/components/testing/router";

function openLink(search: string) {
  navigation.search = search;
  window.history.replaceState(null, "", `/reset-password${search}`);
}

async function fill(user: UserEvent, first: string, second: string) {
  await user.type(screen.getByLabelText("Yeni şifre"), first);
  await user.type(screen.getByLabelText("Yeni şifre (tekrar)"), second);
  await user.click(screen.getByRole("button", { name: "Şifreyi değiştir" }));
}

describe("ResetPasswordForm", () => {
  beforeEach(() => window.history.replaceState(null, "", "/"));

  test("the token leaves the address bar at once and is still the one sent", async () => {
    openLink("?token=sirli-token");
    fake.handle(api.recovery.resetPassword, () => ({ ok: true }));
    const { user } = renderApp(<ResetPasswordForm />);
    expect(window.location.search).toBe("");
    expect(window.location.pathname).toBe("/reset-password");
    await fill(user, "yepyeni-sifre-42", "yepyeni-sifre-42");
    expect(fake.called(api.recovery.resetPassword).map((c) => c.args)).toEqual([{ token: "sirli-token", newPassword: "yepyeni-sifre-42" }]);
  });

  test("success says all sessions were closed and links to sign-in", async () => {
    openLink("?token=t1");
    fake.handle(api.recovery.resetPassword, () => ({ ok: true }));
    const { user } = renderApp(<ResetPasswordForm />);
    await fill(user, "yepyeni-sifre-42", "yepyeni-sifre-42");
    expect(await screen.findByRole("status")).toHaveTextContent("Şifren değişti. Bütün oturumların kapatıldı, yeni şifrenle giriş yap.");
    expect(screen.getByRole("link", { name: "Giriş yap" })).toHaveAttribute("href", "/sign-in");
    expect(screen.queryByLabelText("Yeni şifre")).toBeNull();
  });

  test("a missing token shows the invalid-link state and no form", () => {
    openLink("");
    renderApp(<ResetPasswordForm />);
    expect(screen.getByRole("heading", { name: "Bağlantı geçersiz" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Yeni bağlantı iste" })).toHaveAttribute("href", "/forgot-password");
    expect(screen.queryByLabelText("Yeni şifre")).toBeNull();
  });

  test("an invalid or expired token turns the form into the invalid-link state", async () => {
    openLink("?token=eski");
    fake.handle(api.recovery.resetPassword, () => ({ ok: false, userError: { error: "INVALID_TOKEN" } }));
    const { user } = renderApp(<ResetPasswordForm />);
    await fill(user, "yepyeni-sifre-42", "yepyeni-sifre-42");
    expect(await screen.findByRole("heading", { name: "Bağlantı geçersiz" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Bu bağlantı geçersiz ya da süresi dolmuş. Yeni bir tane iste.");
    expect(screen.getByRole("link", { name: "Yeni bağlantı iste" })).toHaveAttribute("href", "/forgot-password");
  });

  test("two different passwords are caught before anything is sent", async () => {
    openLink("?token=t1");
    const { user } = renderApp(<ResetPasswordForm />);
    await fill(user, "yepyeni-sifre-42", "yepyeni-sifre-43");
    expect(await screen.findByRole("alert")).toHaveTextContent("İki şifre aynı değil.");
    expect(fake.called(api.recovery.resetPassword)).toHaveLength(0);
  });

  test("a password rule error stays on the form, with the length filled in", async () => {
    openLink("?token=t1");
    fake.handle(api.recovery.resetPassword, () => ({ ok: false, userError: { error: "PASSWORD_TOO_SHORT", minimumLength: 10 } }));
    const { user } = renderApp(<ResetPasswordForm />);
    await fill(user, "kisa", "kisa");
    expect(await screen.findByRole("alert")).toHaveTextContent("Şifre en az 10 karakter olmalı.");
    expect(screen.getByLabelText("Yeni şifre")).toHaveAttribute("autocomplete", "new-password");
  });

  test("the page is in English when the interface is", async () => {
    openLink("?token=t1");
    renderApp(<ResetPasswordForm />, { locale: "en" });
    expect(screen.getByRole("heading", { name: "Choose a new password" })).toBeInTheDocument();
  });
});
