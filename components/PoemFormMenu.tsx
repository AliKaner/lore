"use client";

import { useEffect, useRef, useState } from "react";
import { Feather } from "lucide-react";
import { usePopupPosition } from "@/lib/popupPosition";
import { useT } from "@/lib/i18n";
import { POEM_FORMS, type PoemForm } from "@/lib/poemForms";

// Picks the poem's form: the syllables each line should have are checked
// as you write (lines off the form show "7/8"), and a form's stanza can be
// dropped in as a skeleton.
export default function PoemFormMenu({
  form,
  lang,
  onChoose,
  onAddStanza,
}: {
  form: PoemForm;
  lang: "tr" | "en";
  onChoose: (form: PoemForm) => void;
  onAddStanza: () => void;
}) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const boxRef = useRef<HTMLDivElement>(null);
  const popupPosition = usePopupPosition(boxRef, open, 320);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        aria-haspopup="true"
        aria-expanded={open}
        title={t("Şiir biçimi")}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-sm transition-colors ${
          open || form.id !== "free" ? "bg-accent-soft/70 text-foreground" : "text-muted hover:bg-accent-soft/60 hover:text-foreground"
        }`}
      >
        <Feather aria-hidden="true" className="h-4 w-4" />
        {form.id !== "free" && <span className="hidden text-xs xl:inline">{t(form.label)}</span>}
      </button>
      {open && (
        <div
          role="menu"
          aria-label={t("Şiir biçimi")}
          className="menu-pop fixed z-[60] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-1.5 shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]"
          style={{ ...popupPosition, transformOrigin: "100% 0" }}
        >
          <p className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Şiir biçimi")}</p>
          <p className="px-2.5 pb-1.5 text-xs leading-snug text-muted">
            {t("Biçim seçince her dizenin hece hedefi izlenir; tutmayan dizeler “7/8” gibi gösterilir.")}
          </p>
          {POEM_FORMS.map((option) => (
            <button
              key={option.id}
              type="button"
              role="menuitemradio"
              aria-checked={option.id === form.id}
              onClick={() => {
                onChoose(option);
                setOpen(false);
              }}
              className={`flex w-full flex-col rounded-xl px-2.5 py-2 text-left transition-colors ${
                option.id === form.id ? "bg-accent-soft/70" : "hover:bg-accent-soft/40"
              }`}
            >
              <span className="flex items-baseline justify-between gap-3 text-sm font-medium">
                {t(option.label)}
                <span className="text-[11px] font-normal tabular-nums text-muted">{option.meter(lang)?.join("-") ?? t("serbest")}</span>
              </span>
              <span className="text-xs leading-snug text-muted">{t(option.hint)}</span>
            </button>
          ))}
          {form.id !== "free" && (
            <>
              <div className="my-1 h-px bg-border" />
              <button
                type="button"
                onClick={() => {
                  onAddStanza();
                  setOpen(false);
                }}
                className="w-full rounded-xl px-2.5 py-2 text-left text-sm hover:bg-accent-soft/40"
              >
                {t("+ Bir {n} dizelik kıta ekle", { n: form.lines })}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
