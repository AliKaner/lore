"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Editor } from "@tiptap/react";
import { Link2 } from "lucide-react";
import { knownWords, loadWords } from "@/lib/completion";
import { usePopupPosition } from "@/lib/popupPosition";
import { useT } from "@/lib/i18n";
import { endingWord, rhymePartners, rhymesFor } from "@/lib/rhymeSuggest";
import { lineContext } from "@/lib/verse";
import { iconButton } from "@/lib/ui";

type Context = { endings: { word: string; line: number }[] } | { message: string };

// Rhyme suggestions for the line being written: words from the writing
// language's list that rhyme with the lines it should rhyme with (those
// the chosen scheme names, or the lines just above). A click puts the word
// at the caret.
export default function RhymeMenu({
  editor,
  lang,
  variant = "toolbar",
}: {
  editor: Editor;
  lang: "tr" | "en";
  variant?: "toolbar" | "bar";
}) {
  const [open, setOpen] = useState(false);
  const [base, setBase] = useState(0);
  const [context, setContext] = useState<Context | null>(null);
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const popupPosition = usePopupPosition(boxRef, open, 320);

  // What to rhyme with is read where the caret is when the menu opens.
  async function show() {
    if (open) return setOpen(false);
    setBase(0);
    setContext(null);
    setOpen(true);
    const { doc, selection } = editor.state;
    const settings = editor.storage.poetryAid;
    const found = lineContext(doc, selection.from, settings.whole);
    if (!found) return setContext({ message: t("Bir şiirin dizesinde dur; uyaklı sözcükler önerilir.") });
    const target = found.poem ? (found.poem.attrs.scheme as string | null) : settings.scheme;
    const partners = rhymePartners(found.before.length, target);
    if (found.before.length === 0) return setContext({ message: t("Üstte uyaklanacak bir dize yok.") });
    if (partners.length === 0) return setContext({ message: t("Hedef düzende bu dize serbest.") });
    const endings = partners
      .map((line) => ({ word: endingWord(lang, found.before[line]), line: line + 1 }))
      .filter((ending, i, all) => ending.word && all.findIndex((other) => other.word === ending.word) === i);
    if (endings.length === 0) return setContext({ message: t("Üstteki dizelerde uyaklanacak sözcük yok.") });
    await loadWords(lang);
    setContext({ endings });
  }

  // Suggestions follow the ending being rhymed with.
  const endings = context && "endings" in context ? context.endings : null;
  const ending = endings?.[Math.min(base, endings.length - 1)]?.word;
  const words = ending ? rhymesFor(lang, ending, knownWords(lang) ?? []) : [];

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!boxRef.current?.contains(target) && !popupRef.current?.contains(target)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function put(word: string) {
    const { from } = editor.state.selection;
    const before = from > 0 ? editor.state.doc.textBetween(from - 1, from, "\n") : "";
    editor.chain().focus().insertContent(before && !/\s/u.test(before) ? ` ${word}` : word).run();
    setOpen(false);
  }

  const bar = variant === "bar";
  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        title={t("Uyak önerisi")}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => void show()}
        className={
          bar
            ? `inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground ${open ? "bg-accent-soft/60 text-foreground" : ""}`
            : `${iconButton} ${open ? "!bg-accent-soft/70 !text-foreground" : ""}`
        }
      >
        <Link2 aria-hidden="true" className={bar ? "h-3.5 w-3.5" : "h-4 w-4"} />
        {bar && <span>{t("Uyak")}</span>}
      </button>
      {open &&
        createPortal(
          <div
            ref={popupRef}
            role="dialog"
            aria-label={t("Uyak önerisi")}
            onMouseDown={(event) => event.preventDefault()}
            className="menu-pop fixed z-[60] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-2 text-foreground shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]"
            style={{ ...popupPosition, transformOrigin: "100% 0" }}
          >
            <p className="px-2 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Uyak önerisi")}</p>
            {context === null && <p className="px-2 py-2 text-xs text-muted">{t("Aranıyor…")}</p>}
            {context && "message" in context && <p className="px-2 py-2 text-xs leading-snug text-muted">{context.message}</p>}
            {endings && (
              <>
                <p className="px-2 pb-1.5 text-xs leading-snug text-muted">{t("Şunlarla uyaklı sözcükler:")}</p>
                <div className="flex flex-wrap gap-1.5 px-2 pb-2">
                  {endings.map((option, i) => (
                    <button
                      key={option.word}
                      type="button"
                      aria-pressed={i === base}
                      onClick={() => setBase(i)}
                      className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors ${
                        i === base ? "border-accent bg-accent-soft/60" : "border-border hover:border-border-hover hover:bg-accent-soft/40"
                      }`}
                    >
                      {option.word}
                      <span className="tabular-nums text-muted">{option.line}</span>
                    </button>
                  ))}
                </div>
                <div className="my-1 h-px bg-border" />
                {words.length === 0 ? (
                  <p className="px-2 py-2 text-xs text-muted">{t("Bu sözcüğe uyaklı bir sözcük bulamadım.")}</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 px-2 pt-2 pb-1">
                    {words.map((word) => (
                      <button
                        key={word}
                        type="button"
                        onClick={() => put(word)}
                        className="inline-flex h-8 items-center rounded-lg border border-border px-2.5 text-sm transition-colors hover:border-border-hover hover:bg-accent-soft/40"
                      >
                        {word}
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
