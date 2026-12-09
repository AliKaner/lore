import { describe, expect, test } from "vitest";
import { act, screen } from "@testing-library/react";
import EmptyState from "@/components/EmptyState";
import NotFoundState from "@/components/NotFoundState";
import SignInPrompt from "@/components/SignInPrompt";
import { fake } from "@/components/testing/convex";
import { navigation } from "@/components/testing/router";
import { renderApp } from "@/components/testing/render";

describe("EmptyState", () => {
  test("shows title, body and actions, with the eyebrow only when given", () => {
    const { rerender } = renderApp(<EmptyState title="Hiç yazı yok">açıklama<a href="/new">başla</a></EmptyState>);
    expect(screen.getByRole("heading", { name: "Hiç yazı yok" })).toBeInTheDocument();
    expect(screen.getByText("açıklama")).toBeInTheDocument();
    rerender(<EmptyState title="Hiç yazı yok" eyebrow="Boş" actions={<a href="/new">Başla</a>} />);
    expect(screen.getByText("Boş")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Başla" })).toHaveAttribute("href", "/new");
  });
});

describe("SignInPrompt", () => {
  test("sends the writer back here after signing in", () => {
    navigation.pathname = "/my-writing/özel yazı";
    renderApp(<SignInPrompt />);
    expect(screen.getByRole("link", { name: "Giriş yap" })).toHaveAttribute("href", `/sign-in?next=${encodeURIComponent("/my-writing/özel yazı")}`);
  });

  test("on the sign-in page itself it does not loop back to it", () => {
    navigation.pathname = "/sign-in";
    renderApp(<SignInPrompt />);
    expect(screen.getByRole("link", { name: "Giriş yap" })).toHaveAttribute("href", "/sign-in");
  });

  test("a custom title replaces the default, and the front page stays reachable", () => {
    navigation.pathname = "/";
    renderApp(<SignInPrompt title="Odaya girmek için giriş yap" />);
    expect(screen.getByRole("heading", { name: "Odaya girmek için giriş yap" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Booktions'ı tanı" })).toHaveAttribute("href", "/");
  });
});

describe("NotFoundState", () => {
  async function settle(advance: (ms: number) => void) {
    await act(async () => advance(900));
  }

  test("waits before believing 'not found', so a slow session does not flash it", () => {
    fake.setAuth({ isLoading: false, isAuthenticated: false });
    const { advance } = renderApp(<NotFoundState />, { fakeTimers: true });
    expect(screen.queryByRole("heading", { name: "Bu yazı bulunamadı" })).not.toBeInTheDocument();
    advance(899);
    expect(screen.queryByRole("heading", { name: "Bu yazı bulunamadı" })).not.toBeInTheDocument();
    advance(1);
    expect(screen.getByRole("heading", { name: "Bu yazı bulunamadı" })).toBeInTheDocument();
  });

  test("while auth is still loading it keeps waiting even after the delay", async () => {
    fake.setAuth({ isLoading: true });
    const { advance } = renderApp(<NotFoundState />, { fakeTimers: true });
    await settle(advance);
    expect(screen.queryByRole("heading", { name: "Bu yazı bulunamadı" })).not.toBeInTheDocument();
  });

  test("a signed-out visitor is offered the front page and sign-in", async () => {
    fake.setAuth({ isAuthenticated: false });
    const { advance } = renderApp(<NotFoundState />, { fakeTimers: true });
    await settle(advance);
    expect(screen.getByRole("link", { name: "Ana sayfaya dön" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Giriş yap" })).toHaveAttribute("href", "/sign-in");
  });

  test("a signed-in writer is offered their desk and a new writing", async () => {
    fake.setAuth({ isAuthenticated: true });
    const { advance } = renderApp(<NotFoundState />, { fakeTimers: true });
    await settle(advance);
    expect(screen.getByRole("link", { name: "Yazılarıma dön" })).toHaveAttribute("href", "/my-writing");
    expect(screen.getByRole("link", { name: "Yeni bir yazı başlat" })).toHaveAttribute("href", "/new");
  });

  test("an explicit back link and title win over the defaults", async () => {
    fake.setAuth({ isAuthenticated: true });
    const { advance } = renderApp(<NotFoundState backHref="/books" backLabel="Kitaplara dön" title="Bölüm yok" />, { fakeTimers: true });
    await settle(advance);
    expect(screen.getByRole("link", { name: "Kitaplara dön" })).toHaveAttribute("href", "/books");
    expect(screen.getByRole("heading", { name: "Bölüm yok" })).toBeInTheDocument();
  });
});
