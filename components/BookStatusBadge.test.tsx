import { describe, expect, test } from "vitest";
import { screen } from "@testing-library/react";
import BookStatusBadge from "@/components/BookStatusBadge";
import { renderApp } from "@/components/testing/render";

describe("BookStatusBadge", () => {
  test("says a complete writing is complete", () => {
    renderApp(<BookStatusBadge status="complete" />);
    expect(screen.getByText("Tamamlandı")).toBeInTheDocument();
    expect(screen.queryByText("Devam ediyor")).not.toBeInTheDocument();
  });

  test.each([["ongoing" as const], [undefined]])("says a writing with status %s is ongoing", (status) => {
    renderApp(<BookStatusBadge status={status} />);
    expect(screen.getByText("Devam ediyor")).toBeInTheDocument();
    expect(screen.queryByText("Tamamlandı")).not.toBeInTheDocument();
  });

  test("speaks English when the interface does", () => {
    renderApp(<BookStatusBadge status="complete" />, { locale: "en" });
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });
});
