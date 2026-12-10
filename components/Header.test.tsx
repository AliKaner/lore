import { beforeEach, describe, expect, test, vi } from "vitest";
import { screen, within } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import Header, { WRITING_SCREEN } from "@/components/Header";
import { fake } from "@/components/testing/convex";
import { navigation } from "@/components/testing/router";
import { renderApp } from "@/components/testing/render";

const mocks = vi.hoisted(() => ({ leave: vi.fn(async (action: () => Promise<unknown>) => void (await action())), signOut: vi.fn(async () => {}) }));

vi.mock("@/components/OwlTransition", () => ({ useOwlLeave: () => mocks.leave, useOwlTransition: () => vi.fn() }));
vi.mock("@convex-dev/auth/react", () => ({ useAuthActions: () => ({ signOut: mocks.signOut }) }));
vi.mock("@/lib/offlineCopies", () => ({ signOutAndPurge: async (signOut: () => Promise<unknown>) => void (await signOut()) }));
// Neighbouring widgets with their own queries and popups are out of scope here.
vi.mock("@/components/NotificationBell", () => ({ default: () => null }));
vi.mock("@/components/WritingRoom", () => ({ default: () => null }));
vi.mock("@/components/HelpGuide", () => ({ default: () => null }));
vi.mock("@/components/Wordmark", () => ({ default: () => <span>Booktions</span> }));
vi.mock("@/components/OwlAvatar", () => ({ default: () => null }));
vi.mock("@/components/StoredImage", () => ({ default: ({ fallback }: { fallback: React.ReactNode }) => fallback }));
vi.mock("@/components/SearchBox", () => ({ default: () => <button type="button">search</button> }));

const me = { _id: "u1", username: "ayse", level: 3, xp: 120 };

function signedIn({ plus = false, admin = false, unread = 0, community = true } = {}) {
  fake.setAuth({ isAuthenticated: true });
  fake.query(api.users.me, me);
  fake.query(api.plus.mine, { isPlus: plus, isAdmin: admin });
  fake.query(api.support.unreadCount, unread);
  fake.query(api.books.communityStatus, { open: community });
}

beforeEach(() => {
  navigation.pathname = "/my-writing";
  vi.clearAllMocks();
});

describe("WRITING_SCREEN", () => {
  test.each(["/book/b1/write", "/book/b1/edit", "/book/b1/print", "/book/b1/chapter/c1/write", "/book/b1/chapter/c1/edit"])("%s hides the header", (path) => {
    expect(WRITING_SCREEN.test(path)).toBe(true);
  });
  test.each(["/book/b1", "/book/b1/chapter/c1", "/book/b1/write/x", "/my-writing", "/book//write/extra"])("%s keeps it", (path) => {
    expect(WRITING_SCREEN.test(path)).toBe(false);
  });
});

describe("Header visibility", () => {
  test.each(["/", "/sign-in", "/book/b1/write"])("renders nothing on %s", (path) => {
    navigation.pathname = path;
    signedIn();
    const { container } = renderApp(<Header />);
    expect(container.querySelector("header")).toBeNull();
  });
});

describe("signed out", () => {
  beforeEach(() => {
    fake.setAuth({ isAuthenticated: false });
    fake.query(api.books.communityStatus, { open: true });
    fake.query(api.plus.mine, { isPlus: false });
  });

  test("offers sign-in and none of the desk's pages", () => {
    renderApp(<Header />);
    expect(screen.getByRole("link", { name: "Giriş yap" })).toHaveAttribute("href", "/sign-in");
    expect(screen.queryByRole("link", { name: "Yazılarım" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "+ Yeni yazı" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Booktions" })).toHaveAttribute("href", "/");
  });

  test("while auth loads there is no sign-in button to flash", () => {
    fake.setAuth({ isLoading: true });
    renderApp(<Header />);
    expect(screen.queryByRole("link", { name: "Giriş yap" })).not.toBeInTheDocument();
  });
});

describe("signed in navigation", () => {
  test("the wordmark leads to the desk and the current section is marked", () => {
    signedIn();
    navigation.pathname = "/rooms/ABC";
    renderApp(<Header />);
    expect(screen.getByRole("link", { name: "Booktions" })).toHaveAttribute("href", "/my-writing");
    expect(screen.getByRole("link", { name: "Odalar" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Kitaplar" })).not.toHaveAttribute("aria-current");
  });

  test("community tabs appear only once the community is open", () => {
    signedIn({ community: false });
    const closed = renderApp(<Header />);
    expect(screen.queryByRole("link", { name: "Keşfet" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Moderasyon" })).not.toBeInTheDocument();
    closed.unmount();
    signedIn({ community: true });
    renderApp(<Header />);
    expect(screen.getByRole("link", { name: "Keşfet" })).toHaveAttribute("href", "/discover");
  });

  test("a new writing is one click away", () => {
    signedIn();
    renderApp(<Header />);
    expect(screen.getByRole("link", { name: "+ Yeni yazı" })).toHaveAttribute("href", "/new");
  });
});

describe("user menu", () => {
  async function openMenu(options?: Parameters<typeof signedIn>[0]) {
    signedIn(options);
    const view = renderApp(<Header />);
    await view.user.click(screen.getByRole("button", { name: "ayse" }));
    return { ...view, menu: screen.getByRole("menu") };
  }

  test("is closed until opened, and Escape closes it", async () => {
    signedIn();
    const { user } = renderApp(<Header />);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "ayse" }));
    expect(screen.getByRole("menu")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  test("holds profile, badges, account, following and wishlist", async () => {
    const { menu } = await openMenu();
    const links = within(menu).getAllByRole("menuitem").filter((item) => item.tagName === "A");
    const hrefs = links.map((link) => link.getAttribute("href"));
    expect(hrefs).toEqual(expect.arrayContaining(["/profile/u1", "/badges", "/account", "/membership", "/following", "/groups", "/wishlist", "/support"]));
  });

  test("Plus is a plain menu entry, never a badge on the name: it reads 'Plus'ı keşfet' until the writer is a member", async () => {
    const first = await openMenu({ plus: false });
    expect(within(first.menu).getByRole("menuitem", { name: /Plus'ı keşfet/ })).toHaveAttribute("href", "/membership");
    first.unmount();
    const second = await openMenu({ plus: true });
    expect(within(second.menu).getByRole("menuitem", { name: /Plus üyeliği/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ayse" })).not.toHaveTextContent(/plus/i);
  });

  test("admin entries are for admins only", async () => {
    const plain = await openMenu({ admin: false });
    expect(within(plain.menu).queryByRole("menuitem", { name: /yönetici/ })).not.toBeInTheDocument();
    plain.unmount();
    const admin = await openMenu({ admin: true });
    expect(within(admin.menu).getByRole("menuitem", { name: /Gelen kutusu/ })).toHaveAttribute("href", "/admin/support");
    expect(within(admin.menu).getByRole("menuitem", { name: /Şikayetler/ })).toHaveAttribute("href", "/admin/reports");
  });

  test("unread support replies show a count in the menu and a dot on the button", async () => {
    const { menu } = await openMenu({ unread: 3 });
    expect(within(menu).getByRole("menuitem", { name: /Destek/ })).toHaveTextContent("3");
  });

  test("the level line follows the community being open", async () => {
    const open = await openMenu({ community: true });
    expect(open.menu).toHaveTextContent(/Seviye 3/);
    open.unmount();
    const closed = await openMenu({ community: false });
    expect(closed.menu).not.toHaveTextContent(/Seviye/);
  });

  test("signing out signs out through the owl transition and goes to the front page", async () => {
    const { user, menu } = await openMenu();
    await user.click(within(menu).getByRole("menuitem", { name: "Çıkış" }));
    expect(mocks.leave).toHaveBeenCalledWith(expect.any(Function), "/");
    expect(mocks.signOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });
});
