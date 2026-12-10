import { describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import DeleteGroup from "@/components/DeleteGroup";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";
import { router } from "@/components/testing/router";

describe("DeleteGroup", () => {
  test("the first click only asks; confirming deletes and goes back to the groups", async () => {
    const { user } = renderApp(<DeleteGroup groupId={"g1" as never} />);
    await user.click(screen.getByRole("button", { name: "Grubu sil" }));
    expect(fake.called(api.groups.remove)).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Evet, grubu sil" }));
    expect(fake.called(api.groups.remove).map((c) => c.args)).toEqual([{ groupId: "g1" }]);
    expect(router.push).toHaveBeenCalledWith("/groups");
  });

  test("backing out deletes nothing", async () => {
    const { user } = renderApp(<DeleteGroup groupId={"g1" as never} />);
    await user.click(screen.getByRole("button", { name: "Grubu sil" }));
    await user.click(screen.getByRole("button", { name: "Vazgeç" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(fake.called(api.groups.remove)).toHaveLength(0);
  });

  test("a failure stays on the page and is reported", async () => {
    fake.handle(api.groups.remove, () => {
      throw new Error("Grubu yalnızca sahibi siler.");
    });
    const { user } = renderApp(<DeleteGroup groupId={"g1" as never} />);
    await user.click(screen.getByRole("button", { name: "Grubu sil" }));
    await user.click(screen.getByRole("button", { name: "Evet, grubu sil" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("yalnızca sahibi");
    expect(router.push).not.toHaveBeenCalled();
  });
});
