"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { Palette } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { BOOK_MODELS, DESK_MODELS, SHELF_MODELS, type ShelfStyle } from "@/convex/shelfStyle";
import { useT } from "@/lib/i18n";
import { pillActive, pillInactive } from "@/lib/ui";
import { toastErrorMessage, useToast } from "@/components/Toaster";

const NAMES: Record<string, string> = {
  framed: "Çerçeveli",
  leather: "Deri cilt",
  modern: "Modern",
  label: "Etiketli",
  light: "Açık raf",
  wood: "Ahşap raf",
  floating: "Rafsız",
  night: "Gece vitrini",
  card: "Kart masa",
  paper: "Defter",
  ink: "Mürekkep",
};

const GROUPS = [
  ["book", "Kitap modeli", BOOK_MODELS],
  ["shelf", "Raf modeli", SHELF_MODELS],
  ["desk", "Masa modeli", DESK_MODELS],
] as const;

// Picks how one's books, shelf and desk look; each choice is saved at once.
export default function ShelfStyleButton({ value }: { value: ShelfStyle }) {
  const t = useT();
  const save = useMutation(api.users.setShelfStyle);
  const [open, setOpen] = useState(false);
  const showToast = useToast();

  async function choose(style: ShelfStyle) {
    try {
      await save({ style });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }
  return (
    <div className="relative" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`${pillInactive} !h-10`}>
        <Palette aria-hidden="true" /> {t("Rafı özelleştir")}
      </button>
      {open && (
        <>
          <div aria-hidden="true" className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div className="menu-pop absolute right-0 top-full z-40 mt-2 w-[min(22rem,85vw)] space-y-3 rounded-2xl border border-border bg-surface p-4 shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]">
            {GROUPS.map(([key, heading, options]) => (
              <fieldset key={key}>
                <legend className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-muted">{t(heading)}</legend>
                <div className="flex flex-wrap gap-1.5">
                  {options.map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-pressed={value[key] === option}
                      onClick={() => void choose({ ...value, [key]: option })}
                      className={value[key] === option ? pillActive : pillInactive}
                    >
                      {t(NAMES[option])}
                    </button>
                  ))}
                </div>
              </fieldset>
            ))}
            <p className="text-xs text-muted">{t("Başkaları da kitaplarını seçtiğin gibi görür.")}</p>
          </div>
        </>
      )}
    </div>
  );
}
