import { beforeEach, describe, expect, test, vi } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import ExportMenu from "@/components/ExportMenu";
import { fake } from "@/components/testing/convex";
import { renderApp } from "@/components/testing/render";

const mocks = vi.hoisted(() => ({
  download: vi.fn(),
  toDocx: vi.fn(async () => new Blob(["docx"])),
  toEpub: vi.fn(async () => new Blob(["epub"])),
}));
vi.mock("@/lib/exportFormats", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/exportFormats")>()),
  download: mocks.download,
  toDocx: mocks.toDocx,
}));
vi.mock("@/lib/epub", () => ({ toEpub: mocks.toEpub }));

const bookId = "b1" as Id<"books">;
const data = {
  book: { title: "Kış Masalı", description: "" },
  chapters: [{ _id: "c1", title: "Bir", content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Karlar yağdı." }] }] }), onMainLine: true, status: "published" }, { _id: "c2", title: "Dal", content: JSON.stringify({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Başka son." }] }] }), onMainLine: false, status: "published" }],
};

beforeEach(() => {
  Object.values(mocks).forEach((fn) => fn.mockClear());
  fake.query(api.exports.bookForExport, data);
});

async function open() {
  const view = renderApp(<ExportMenu bookId={bookId} />);
  await view.user.click(screen.getByRole("button", { name: /Dışa aktar/ }));
  return view;
}

describe("ExportMenu", () => {
  test("stays closed until asked, and Escape closes it", async () => {
    const { user } = renderApp(<ExportMenu bookId={bookId} />);
    expect(screen.queryByText("Markdown")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Dışa aktar/ }));
    expect(screen.getByText("Markdown")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByText("Markdown")).not.toBeInTheDocument();
  });

  test("Markdown downloads the book's text under its slug", async () => {
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: /Markdown/ }));
    await waitFor(() => expect(mocks.download).toHaveBeenCalledTimes(1));
    const [blob, name] = mocks.download.mock.calls[0] as unknown as [Blob, string];
    expect(name).toBe("kis-masali.md");
    const text = await blob.text();
    expect(text).toContain("Karlar yağdı.");
    expect(text).not.toContain("Başka son.");
    expect(screen.queryByText("Markdown")).not.toBeInTheDocument();
  });

  test("Word builds a docx of the main line by default, every branch when ticked", async () => {
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: /Word belgesi/ }));
    await waitFor(() => expect(mocks.toDocx).toHaveBeenCalledWith(data, "main"));
    expect(mocks.download.mock.calls[0][1]).toBe("kis-masali.docx");
    await user.click(screen.getByRole("button", { name: /Dışa aktar/ }));
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Word belgesi/ }));
    await waitFor(() => expect(mocks.toDocx).toHaveBeenLastCalledWith(data, "all"));
  });

  test("EPUB is built in the reader's language", async () => {
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: /EPUB/ }));
    await waitFor(() => expect(mocks.toEpub).toHaveBeenCalledWith(data, "main", "tr"));
    expect(mocks.download.mock.calls[0][1]).toBe("kis-masali.epub");
  });

  test("PDF is the print page, carrying the scope", async () => {
    const { user } = await open();
    expect(screen.getByRole("link", { name: /PDF/ })).toHaveAttribute("href", `/book/${bookId}/print`);
    await user.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("link", { name: /PDF/ })).toHaveAttribute("href", `/book/${bookId}/print?scope=all`);
  });

  test("when the book cannot be exported (not the owner) nothing downloads and the writer is told", async () => {
    fake.query(api.exports.bookForExport, null);
    const { user } = await open();
    await user.click(screen.getByRole("button", { name: /Markdown/ }));
    expect(await screen.findByText("Dosya hazırlanamadı. Tekrar dene.")).toBeInTheDocument();
    expect(mocks.download).not.toHaveBeenCalled();
  });
});
