// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { changedBlocks } from "@/lib/docChanges";
import { ReadingAids, readingAidsKey } from "@/lib/editorExtensions";
import { destroyEditors, doc, makeEditor, p, t } from "@/lib/test-utils/headlessEditor";

afterEach(destroyEditors);

const text = () => doc(p(t("Selin limanda bekledi.")), p(t("Deniz durgundu.")), p(t("Selin döndü.")));
const marks = (editor: ReturnType<typeof makeEditor>) =>
  readingAidsKey.getState(editor.state)!.find().map((d) => [d.from, d.to]).sort((a, b) => a[0] - b[0]);

describe("changedBlocks", () => {
  it("covers only the edited paragraph", () => {
    const editor = makeEditor([], text());
    const before = editor.state.doc;
    editor.commands.insertContentAt(26, "x");
    const range = changedBlocks(before, editor.state.doc)!;
    expect(range).toEqual({ from: before.child(0).nodeSize, to: before.child(0).nodeSize + editor.state.doc.child(1).nodeSize });
    expect(changedBlocks(before, before)).toBeNull();
  });

  it("keeps name marks as a full reading would after edits", () => {
    const editor = makeEditor([ReadingAids], text());
    const names = [{ name: "Selin", kind: "character" as const }];
    editor.commands.setReadingAids({ names, bionic: false });
    editor.commands.insertContentAt(1, "Selin ve ");
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, " Selin yine geldi.");
    editor.commands.insertContentAt(editor.state.doc.content.size, p(t("Selin döndü.")));
    editor.commands.deleteRange({ from: 3, to: 40 });
    const after = marks(editor);
    editor.commands.setReadingAids({ names, bionic: false });
    expect(after).toEqual(marks(editor));
  });
});
