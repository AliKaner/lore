import { describe, expect, test, vi } from "vitest";
import { screen } from "@testing-library/react";
import PaperPicker from "@/components/PaperPicker";
import { renderApp } from "@/components/testing/render";
import { PAPERS, paperById } from "@/lib/paper";

describe("PaperPicker", () => {
  test("offers free layout plus every paper size, with the current one checked", async () => {
    const { user } = renderApp(<PaperPicker paper={paperById("a4")} pages={3} onChoose={vi.fn()} />);
    await user.click(screen.getByTitle("Sayfa görünümü"));
    const items = screen.getAllByRole("menuitemradio");
    expect(items).toHaveLength(PAPERS.length + 1);
    expect(screen.getByRole("menuitemradio", { name: /A4/ })).toBeChecked();
    expect(screen.getByRole("menuitemradio", { name: /Serbest/ })).not.toBeChecked();
  });

  test("choosing a size reports its id and closes the menu", async () => {
    const onChoose = vi.fn();
    const { user } = renderApp(<PaperPicker paper={null} pages={1} onChoose={onChoose} />);
    await user.click(screen.getByTitle("Sayfa görünümü"));
    await user.click(screen.getByRole("menuitemradio", { name: /A5/ }));
    expect(onChoose).toHaveBeenCalledWith("a5");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  test("free layout reports null", async () => {
    const onChoose = vi.fn();
    const { user } = renderApp(<PaperPicker paper={paperById("b5")} pages={2} onChoose={onChoose} />);
    await user.click(screen.getByTitle("Sayfa görünümü"));
    await user.click(screen.getByRole("menuitemradio", { name: /Serbest/ }));
    expect(onChoose).toHaveBeenCalledWith(null);
  });

  test("the page count shows only when a paper is chosen", () => {
    const first = renderApp(<PaperPicker paper={null} pages={5} onChoose={vi.fn()} />);
    expect(screen.queryByText("5 sayfa")).not.toBeInTheDocument();
    first.unmount();
    renderApp(<PaperPicker paper={paperById("a5")} pages={5} onChoose={vi.fn()} />);
    expect(screen.getByText("5 sayfa")).toBeInTheDocument();
  });
});
