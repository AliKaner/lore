// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Editor } from "@tiptap/core";
import { FlashChanges, flashKey } from "@/lib/flashExtension";
import { destroyEditors, doc, makeEditor, p, t } from "@/lib/test-utils/headlessEditor";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  destroyEditors();
  vi.useRealTimers();
});

const flashed = (editor: Editor) =>
  flashKey
    .getState(editor.state)!
    .find()
    .map((d) => [d.from, d.to])
    .sort((a, b) => a[0] - b[0]);
const make = () => makeEditor([FlashChanges], doc(p(t("Merhaba dünya, güzel gün"))));

describe("FlashChanges", () => {
  it("starts with nothing flashed", () => {
    expect(flashed(make())).toEqual([]);
  });

  it("marks the given ranges and leaves the text alone", () => {
    const editor = make();
    const before = editor.getJSON();
    editor.commands.flashRanges([
      { from: 1, to: 8 },
      { from: 16, to: 21 },
    ]);
    expect(flashed(editor)).toEqual([
      [1, 8],
      [16, 21],
    ]);
    expect(editor.getJSON()).toEqual(before);
  });

  it("a second flash gets its full time instead of being cut short by the first one's timer", () => {
    const editor = make();
    editor.commands.flashRanges([{ from: 1, to: 8 }]);
    vi.advanceTimersByTime(3000);
    editor.commands.flashRanges([{ from: 9, to: 14 }]);
    vi.advanceTimersByTime(3000);
    expect(flashed(editor)).toEqual([[9, 14]]);
    vi.advanceTimersByTime(1500);
    expect(flashed(editor)).toEqual([]);
  });

  it("drops empty and backwards ranges", () => {
    const editor = make();
    editor.commands.flashRanges([
      { from: 3, to: 3 },
      { from: 9, to: 5 },
      { from: 1, to: 2 },
    ]);
    expect(flashed(editor)).toEqual([[1, 2]]);
  });

  it("replaces an earlier flash with the new ranges", () => {
    const editor = make();
    editor.commands.flashRanges([{ from: 1, to: 8 }]);
    editor.commands.flashRanges([{ from: 10, to: 15 }]);
    expect(flashed(editor)).toEqual([[10, 15]]);
  });

  it("fades after a few seconds", () => {
    const editor = make();
    editor.commands.flashRanges([{ from: 1, to: 8 }]);
    vi.advanceTimersByTime(4499);
    expect(flashed(editor)).toEqual([[1, 8]]);
    vi.advanceTimersByTime(1);
    expect(flashed(editor)).toEqual([]);
  });

  it("follows the text when it is edited while flashing", () => {
    const editor = make();
    editor.commands.flashRanges([{ from: 9, to: 14 }]);
    editor.view.dispatch(editor.state.tr.insertText("Ey! ", 1));
    expect(flashed(editor)).toEqual([[13, 18]]);
    expect(editor.state.doc.textBetween(13, 18)).toBe("dünya");
  });

  it("does not touch a destroyed editor when the timer fires", () => {
    const editor = make();
    editor.commands.flashRanges([{ from: 1, to: 8 }]);
    editor.destroy();
    expect(() => vi.advanceTimersByTime(5000)).not.toThrow();
  });

  it("flashRanges can be checked with can() without starting a timer", () => {
    const editor = make();
    const timers = vi.getTimerCount();
    expect(editor.can().flashRanges([{ from: 1, to: 8 }])).toBe(true);
    expect(vi.getTimerCount()).toBe(timers);
    expect(flashed(editor)).toEqual([]);
  });
});
