import { describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import { ChapterReader } from "@/components/Editor";
import { renderApp } from "@/components/testing/render";

const doc = (text: string) =>
  JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });

describe("ChapterReader", () => {
  test("shows the chapter text, and follows it when the text changes under the reader", async () => {
    const view = renderApp(<ChapterReader content={doc("The keeper recieved a parcel.")} />);
    expect(await screen.findByText("The keeper recieved a parcel.")).toBeInTheDocument();

    view.rerender(<ChapterReader content={doc("The keeper received a parcel.")} />);
    expect(await screen.findByText("The keeper received a parcel.")).toBeInTheDocument();
    expect(screen.queryByText("The keeper recieved a parcel.")).not.toBeInTheDocument();
  });
});
