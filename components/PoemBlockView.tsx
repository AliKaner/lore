"use client";

import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer, useEditorState, type NodeViewProps } from "@tiptap/react";
import PoemFormMenu from "@/components/PoemFormMenu";
import RhymeMenu from "@/components/RhymeMenu";
import { useT } from "@/lib/i18n";
import { formById } from "@/lib/poemForms";
import { PoemBlock } from "@/lib/poetryExtension";

// A poem block as the writer sees it: the verse, with a small bar above it
// (while the caret is in it or the pointer over it) to pick its form and
// rhyme scheme, ask for rhymes or take it back to prose.
function PoemBlockView({ node, editor, getPos }: NodeViewProps) {
  const t = useT();
  const lang = useEditorState({ editor, selector: ({ editor: e }) => e.storage.poetryAid.lang });
  const form = formById(node.attrs.form);
  const scheme = (node.attrs.scheme as string | null) ?? null;

  function change(attrs: { form?: string | null; scheme?: string | null }) {
    const pos = getPos();
    if (pos === undefined) return;
    editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs }));
  }

  return (
    <NodeViewWrapper className="poem-block" data-poem="">
      <div className="poem-bar" contentEditable={false}>
        <PoemFormMenu
          variant="bar"
          form={form}
          scheme={scheme}
          lang={lang}
          title={t("Şiir bloğu")}
          hint={t("Her satır bir dize; boş bir satır kıtayı ayırır. Enter yeni dize açar, art arda üç Enter şiirden çıkarır.")}
          onForm={(option) => change({ form: option.id === "free" ? null : option.id })}
          onScheme={(id) => change({ scheme: id })}
          actions={[
            {
              label: t("Şiir bloğunu düzyazıya çevir"),
              run: () => {
                const pos = getPos();
                if (pos !== undefined) editor.chain().focus().setTextSelection(pos + 2).togglePoem().run();
              },
            },
          ]}
        />
        <RhymeMenu variant="bar" editor={editor} lang={lang} />
      </div>
      <NodeViewContent className="poem-lines" />
    </NodeViewWrapper>
  );
}

export const EditablePoemBlock = PoemBlock.extend({
  addNodeView() {
    return ReactNodeViewRenderer(PoemBlockView);
  },
});
