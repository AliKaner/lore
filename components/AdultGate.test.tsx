import { describe, expect, test } from "vitest";
import { render, screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import AdultGate, { AdultBlur, ContentBadges } from "@/components/AdultGate";
import BookAdultGate from "@/components/BookAdultGate";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import type { Id } from "@/convex/_generated/dataModel";

const bookId = "book1" as Id<"books">;
const CONFIRM = /18 yaşındayım/;

describe("AdultGate", () => {
  test("holds back +18 text until the reader confirms, then remembers it on this device", async () => {
    const { user, unmount } = renderApp(<AdultGate adult>secret text</AdultGate>);
    expect(screen.queryByText("secret text")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: CONFIRM }));
    expect(screen.getByText("secret text")).toBeInTheDocument();
    expect(window.localStorage.getItem("booktion:18")).toBe("1");
    unmount();
    renderApp(<AdultGate adult>secret text</AdultGate>);
    expect(screen.getByText("secret text")).toBeInTheDocument();
  });

  test("never gates a writing that is not +18, nor its own writer", () => {
    renderApp(
      <>
        <AdultGate adult={false}><p>plain</p></AdultGate>
        <AdultGate adult exempt>
          <p>mine</p>
        </AdultGate>
      </>,
    );
    expect(screen.getByText("plain")).toBeInTheDocument();
    expect(screen.getByText("mine")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: CONFIRM })).not.toBeInTheDocument();
  });

  test("the way back is a link home, and not confirming reveals nothing", () => {
    renderApp(<AdultGate adult>secret</AdultGate>);
    expect(screen.getByRole("link", { name: "Geri dön" })).toHaveAttribute("href", "/");
    expect(screen.queryByText("secret")).not.toBeInTheDocument();
  });
});

describe("AdultBlur", () => {
  test("hides a +18 cover from assistive tech and focus until confirmed", () => {
    const { container } = renderApp(<AdultBlur adult>cover</AdultBlur>);
    const wrapper = container.querySelector("[inert]");
    expect(wrapper).toHaveAttribute("aria-hidden", "true");
    expect(wrapper).toHaveTextContent("cover");
  });

  test("leaves everything else alone", () => {
    const { container } = renderApp(<AdultBlur>cover</AdultBlur>);
    expect(container.querySelector("[inert]")).toBeNull();
    expect(screen.getByText("cover")).toBeVisible();
  });

  test("shows once the device has confirmed age", () => {
    window.localStorage.setItem("booktion:18", "1");
    const { container } = renderApp(<AdultBlur adult>cover</AdultBlur>);
    expect(container.querySelector("[inert]")).toBeNull();
  });
});

describe("ContentBadges", () => {
  test("marks +18 and smut independently, and nothing when neither", () => {
    const { container, rerender } = render(<ContentBadges />);
    expect(container).toBeEmptyDOMElement();
    rerender(<ContentBadges adult />);
    expect(screen.getByText("+18")).toBeInTheDocument();
    expect(screen.queryByText("Smut")).not.toBeInTheDocument();
    rerender(<ContentBadges smut />);
    expect(screen.getByText("Smut")).toBeInTheDocument();
    expect(screen.queryByText("+18")).not.toBeInTheDocument();
  });
});

describe("BookAdultGate", () => {
  const page = (
    <BookAdultGate bookId={bookId}>
      <p>chapter text</p>
    </BookAdultGate>
  );
  function know(answers: { book: unknown; me?: unknown; role?: unknown }) {
    fake.query(api.books.get, answers.book);
    fake.query(api.users.me, "me" in answers ? answers.me : null);
    fake.query(api.members.myRole, "role" in answers ? answers.role : null);
  }

  test("shows nothing of the writing while the book is still loading", () => {
    know({ book: undefined });
    renderApp(page);
    expect(screen.queryByText("chapter text")).not.toBeInTheDocument();
  });

  test("a +18 book stays gated while the reader's identity is unknown", () => {
    know({ book: { adult: true, ownerId: "u1" }, me: undefined, role: undefined });
    renderApp(page);
    expect(screen.queryByText("chapter text")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: CONFIRM })).not.toBeInTheDocument();
  });

  test("smut alone gates too, until confirmed", async () => {
    know({ book: { smut: true, ownerId: "u1" } });
    const { user } = renderApp(page);
    expect(screen.queryByText("chapter text")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: CONFIRM }));
    expect(screen.getByText("chapter text")).toBeInTheDocument();
  });

  test("the owner and co-writers pass without confirming", () => {
    know({ book: { adult: true, ownerId: "u1" }, me: { _id: "u1" }, role: "owner" });
    const first = renderApp(page);
    expect(screen.getByText("chapter text")).toBeInTheDocument();
    first.unmount();
    know({ book: { adult: true, ownerId: "u1" }, me: { _id: "u2" }, role: "coauthor" });
    renderApp(page);
    expect(screen.getByText("chapter text")).toBeInTheDocument();
  });

  test("a stranger signed in is still gated", () => {
    know({ book: { adult: true, ownerId: "u1" }, me: { _id: "u2" }, role: null });
    renderApp(page);
    expect(screen.queryByText("chapter text")).not.toBeInTheDocument();
  });

  test("an unknown or private book renders the page (which says not-found itself)", () => {
    know({ book: null });
    renderApp(page);
    expect(screen.getByText("chapter text")).toBeInTheDocument();
  });

  test("an ordinary book is never gated", () => {
    know({ book: { ownerId: "u1" } });
    renderApp(page);
    expect(screen.getByText("chapter text")).toBeInTheDocument();
  });
});
