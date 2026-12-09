import { beforeEach, describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import CommentSection from "@/components/CommentSection";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const comment = (id: string, over: Record<string, unknown> = {}) => ({
  _id: id,
  username: "ayse",
  content: `yorum ${id}`,
  createdAt: Date.now(),
  canDelete: false,
  canReport: true,
  ...over,
});
const reports = () => fake.called(api.reports.create).map((call) => call.args);

function show(comments: unknown[]) {
  fake.query(api.social.listComments, { results: comments });
  return renderApp(<CommentSection targetType="book" targetId="b1" />);
}

beforeEach(() => fake.reset());

describe("CommentSection reporting", () => {
  test("others' comments can be reported; one's own and signed-out ones show no control", () => {
    show([comment("c1"), comment("c2", { canReport: false, canDelete: true }), comment("c3", { canReport: false })]);
    expect(screen.getAllByRole("button", { name: /Bildir/ })).toHaveLength(1);
  });

  test("sends the reason for that comment and confirms with a toast", async () => {
    const { user } = show([comment("c1"), comment("c9")]);
    await user.click(screen.getAllByRole("button", { name: /Bildir/ })[1]);
    await user.type(screen.getByPlaceholderText("Neden bildiriyorsun?"), "  hakaret  ");
    await user.keyboard("{Enter}");
    expect(reports()).toEqual([{ targetType: "comment", targetId: "c9", reason: "hakaret" }]);
    expect(await screen.findByRole("alert")).toHaveTextContent("Bildirildi");
  });
});
