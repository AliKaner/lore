"use client";

import { useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { recordIcon } from "@/components/ProjectIcon";
import type { ProjectRecord } from "@/convex/projectStyle";
import { useI18n } from "@/lib/i18n";
import { activeMention } from "@/lib/mentions";

// Something a link can point to. `href` is where the chip leads (a document's by default).
export type DocRef = { id: string; title: string; path?: string; kind?: ProjectRecord; href?: string };

type Trigger = { from: number; to: number; query: string; left: number; top: number; mention: boolean };

const MAX = 6;

// Typing `[[` in a project document opens a list of the project's documents,
// and `@` one of the world's entries (characters, places…); the name typed
// after it narrows the list, Enter (or a click) puts the link in.
export default function DocLinkMenu({ editor, docs, mentions = [] }: { editor: Editor; docs: DocRef[]; mentions?: DocRef[] }) {
  const { t } = useI18n();
  const [trigger, setTrigger] = useState<Trigger | null>(null);
  const [index, setIndex] = useState(0);
  const dismissed = useRef<number | null>(null);
  const last = useRef({ from: -1, query: "" });

  useEffect(() => {
    const look = () => {
      const { selection } = editor.state;
      if (!selection.empty || !editor.isEditable) return setTrigger(null);
      const { $from } = selection;
      const before = $from.parent.textBetween(Math.max(0, $from.parentOffset - 80), $from.parentOffset, undefined, "￼");
      const brackets = /\[\[([^[\]]*)$/u.exec(before);
      const mention = brackets ? null : activeMention(before, before.length);
      // How much of the text before the caret is the trigger, and what was typed after it.
      const found = brackets ? { query: brackets[1], length: brackets[0].length } : mention ? { query: mention.query, length: before.length - mention.at } : null;
      if (!found) {
        dismissed.current = null;
        return setTrigger(null);
      }
      const { query } = found;
      const from = selection.from - found.length;
      if (dismissed.current === from) return setTrigger(null);
      const rect = editor.view.coordsAtPos(selection.from);
      if (last.current.from !== from || last.current.query !== query) {
        last.current = { from, query };
        setIndex(0);
      }
      setTrigger({ from, to: selection.from, query, left: rect.left, top: rect.bottom, mention: !brackets });
    };
    const close = () => setTrigger(null);
    editor.on("transaction", look);
    editor.on("blur", close);
    return () => {
      editor.off("transaction", look);
      editor.off("blur", close);
    };
  }, [editor]);

  const query = trigger?.query.trim().toLocaleLowerCase() ?? "";
  const list = trigger?.mention ? mentions : docs;
  const matches = trigger ? list.filter((doc) => doc.title.toLocaleLowerCase().includes(query)).slice(0, MAX) : [];
  const chosen = Math.min(index, Math.max(0, matches.length - 1));
  // An "@" with nothing to offer is just a character being typed.
  const shown = trigger !== null && (!trigger.mention || matches.length > 0);

  function pick(doc: DocRef) {
    if (!trigger) return;
    editor
      .chain()
      .focus()
      .insertContentAt({ from: trigger.from, to: trigger.to }, [
        { type: "docLink", attrs: { href: doc.href ?? `#doc-${doc.id}`, title: doc.title } },
        { type: "text", text: " " },
      ])
      .run();
    setTrigger(null);
  }

  useEffect(() => {
    if (!trigger || !shown) return;
    const onKey = (event: KeyboardEvent) => {
      const stop = () => {
        event.preventDefault();
        event.stopPropagation();
      };
      if (event.key === "Escape") {
        stop();
        dismissed.current = trigger.from;
        setTrigger(null);
      } else if (matches.length > 0 && event.key === "ArrowDown") {
        stop();
        setIndex((chosen + 1) % matches.length);
      } else if (matches.length > 0 && event.key === "ArrowUp") {
        stop();
        setIndex((chosen - 1 + matches.length) % matches.length);
      } else if (matches.length > 0 && (event.key === "Enter" || event.key === "Tab")) {
        stop();
        pick(matches[chosen]);
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trigger, shown, matches.length, chosen]);

  if (!trigger || !shown) return null;
  return (
    <div
      role="listbox"
      aria-label={trigger.mention ? t("Kayda bağla") : t("Belgeye bağla")}
      style={{ left: Math.min(trigger.left, window.innerWidth - 300), top: trigger.top + 6 }}
      className="menu-pop fixed z-[70] w-72 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-[0_20px_40px_-20px_rgba(15,25,57,0.45)]"
    >
      {matches.length === 0 ? (
        <p className="px-2.5 py-2 text-xs text-muted">{docs.length === 0 ? t("Bağlanacak başka belge yok.") : t("Eşleşen belge yok.")}</p>
      ) : (
        matches.map((doc, i) => {
          const Icon = doc.kind ? recordIcon(doc.kind) : null;
          return (
            <button
              key={doc.href ?? doc.id}
              type="button"
              role="option"
              aria-selected={i === chosen}
              onMouseDown={(event) => {
                event.preventDefault();
                pick(doc);
              }}
              onMouseEnter={() => setIndex(i)}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors ${i === chosen ? "bg-accent-soft/70" : ""}`}
            >
              {Icon && <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm">{doc.title}</span>
                {doc.path && <span className="truncate text-xs text-muted">{doc.path}</span>}
              </span>
            </button>
          );
        })
      )}
    </div>
  );
}
