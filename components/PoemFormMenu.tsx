"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ScrollText } from "lucide-react";
import { usePopupPosition } from "@/lib/popupPosition";
import { useT } from "@/lib/i18n";
import { POEM_FORMS, POEM_SCHEMES, type PoemForm } from "@/lib/poemForms";
import { iconButton } from "@/lib/ui";

// Picks the poem's form (the syllables each line should have; lines off it
// show "7/8") and, if wanted, the rhyme scheme its stanzas should follow
// (lines that miss it are flagged). Used in the toolbar of a poetry
// writing, to start a poem inside any other writing, and in the bar of a
// poem block.
export default function PoemFormMenu({
  form,
  scheme,
  lang,
  title,
  hint,
  onForm,
  onScheme,
  actions = [],
  variant = "toolbar",
}: {
  // The form in force; null where choosing one starts something new.
  form: PoemForm | null;
  scheme?: string | null;
  lang: "tr" | "en";
  title: string;
  hint: string;
  onForm: (form: PoemForm) => void;
  // Without it there is no choice of scheme.
  onScheme?: (scheme: string | null) => void;
  actions?: { label: string; run: () => void }[];
  variant?: "toolbar" | "bar";
}) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const popupRef = useRef<HTMLDivElement>(null);
  const popupPosition = usePopupPosition(boxRef, open, 340);
  const chosen = form !== null && form.id !== "free";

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

  const bar = variant === "bar";
  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        title={title}
        // Keeps the caret in the poem while the menu opens.
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((value) => !value)}
        className={
          bar
            ? `inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground ${open ? "bg-accent-soft/60 text-foreground" : ""}`
            : `${iconButton} !w-auto gap-1.5 px-2.5 text-sm ${open || chosen ? "!bg-accent-soft/70 !text-foreground" : ""}`
        }
      >
        <ScrollText aria-hidden="true" className={bar ? "h-3.5 w-3.5" : "h-4 w-4"} />
        {bar ? (
          <span>{chosen ? t(form.label) : t("Serbest")}{scheme ? ` · ${scheme}` : ""}</span>
        ) : (
          chosen && <span className="hidden text-xs xl:inline">{t(form.label)}</span>
        )}
      </button>
      {open &&
        createPortal(
          <div
            ref={popupRef}
            role="menu"
            aria-label={title}
            onMouseDown={(event) => event.preventDefault()}
            className="menu-pop fixed z-[60] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-1.5 text-foreground shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]"
            style={{ ...popupPosition, transformOrigin: "100% 0" }}
          >
            <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{title}</p>
            <p className="px-2.5 pb-1.5 text-xs leading-snug text-muted">{hint}</p>
            {POEM_FORMS.map((option) => (
              <button
                key={option.id}
                type="button"
                role="menuitemradio"
                aria-checked={option.id === form?.id}
                onClick={() => {
                  onForm(option);
                  setOpen(false);
                }}
                className={`flex w-full flex-col rounded-lg px-2.5 py-2.5 text-left transition-colors ${
                  option.id === form?.id ? "bg-accent-soft/70" : "hover:bg-accent-soft/40"
                }`}
              >
                <span className="flex items-baseline justify-between gap-3 text-sm font-medium">
                  {t(option.label)}
                  <span className="text-[11px] font-normal tabular-nums text-muted">{option.meter(lang)?.join("-") ?? t("serbest")}</span>
                </span>
                <span className="text-xs leading-snug text-muted">{t(option.hint)}</span>
              </button>
            ))}
            {onScheme && (
              <>
                <div className="my-1.5 h-px bg-border" />
                <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Uyak düzeni")}</p>
                <p className="px-2.5 pb-1.5 text-xs leading-snug text-muted">{t("Düzene uymayan dizeler “?” ile işaretlenir.")}</p>
                <div role="radiogroup" aria-label={t("Uyak düzeni")} className="flex flex-wrap gap-1.5 px-2.5 pb-2">
                  {[{ id: null, label: "Serbest", hint: "" }, ...POEM_SCHEMES].map((option) => (
                    <button
                      key={option.id ?? "free"}
                      type="button"
                      role="radio"
                      aria-checked={(scheme ?? null) === option.id}
                      title={option.hint ? t(option.hint) : undefined}
                      onClick={() => {
                        onScheme(option.id);
                        setOpen(false);
                      }}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors ${
                        (scheme ?? null) === option.id
                          ? "border-accent bg-accent-soft/60 text-foreground"
                          : "border-border text-foreground hover:border-border-hover hover:bg-accent-soft/40"
                      }`}
                    >
                      {t(option.label)}
                      {option.id && <span className="tabular-nums text-muted">{option.id}</span>}
                    </button>
                  ))}
                </div>
              </>
            )}
            {actions.length > 0 && <div className="my-1.5 h-px bg-border" />}
            {actions.map((action) => (
              <button
                key={action.label}
                type="button"
                onClick={() => {
                  action.run();
                  setOpen(false);
                }}
                className="w-full rounded-lg px-2.5 py-2.5 text-left text-sm transition-colors hover:bg-accent-soft/40"
              >
                {action.label}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  );
}
