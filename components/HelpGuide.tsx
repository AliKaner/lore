"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, CircleHelp } from "lucide-react";
import { useHelpGuide } from "@/lib/localized";
import { useT } from "@/lib/i18n";
import Owl from "@/components/Owl";

// The site's own help guide: headings for each area of the product, and
// under each, what it does and how — closed until clicked, so the header
// button stays a single icon rather than a wall of text.
function HelpDialog({ onClose }: { onClose: () => void }) {
  const t = useT();
  const categories = useHelpGuide();
  const [openCategory, setOpenCategory] = useState<string | null>(categories[0]?.id ?? null);
  const [openItem, setOpenItem] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center p-4 sm:items-center">
      <button
        type="button"
        aria-label={t("Kapat")}
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-ink/25 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-guide-title"
        className="menu-pop relative flex w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_30px_80px_-30px_rgba(15,25,57,0.6)]"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-5 py-4">
          <span className="flex items-center gap-2">
            <Owl className="h-8 w-[1.42rem]" />
            <h2 id="help-guide-title" className="font-display text-xl">
              {t("Yardım")}
            </h2>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("Kapat")}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground"
          >
            ✕
          </button>
        </div>
        <div className="overflow-y-auto px-2 py-2 sm:px-3">
          {categories.map((category) => {
            const categoryOpen = openCategory === category.id;
            return (
              <div key={category.id} className="border-b border-border/60 py-1 last:border-none">
                <button
                  type="button"
                  onClick={() => setOpenCategory(categoryOpen ? null : category.id)}
                  aria-expanded={categoryOpen}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left text-sm font-semibold transition-colors hover:bg-accent-soft/50"
                >
                  {category.title}
                  {categoryOpen ? (
                    <ChevronDown aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
                  ) : (
                    <ChevronRight aria-hidden="true" className="h-4 w-4 shrink-0 text-muted" />
                  )}
                </button>
                {categoryOpen && (
                  <div className="flex flex-col gap-0.5 px-1 pb-2">
                    {category.items.map((item) => {
                      const itemOpen = openItem === item.id;
                      return (
                        <div key={item.id}>
                          <button
                            type="button"
                            onClick={() => setOpenItem(itemOpen ? null : item.id)}
                            aria-expanded={itemOpen}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm text-foreground transition-colors hover:bg-accent-soft/40"
                          >
                            {item.title}
                            {itemOpen ? (
                              <ChevronDown aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted" />
                            ) : (
                              <ChevronRight aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-muted" />
                            )}
                          </button>
                          {itemOpen && (
                            <p className="px-3 pb-2.5 pt-0.5 text-sm leading-relaxed text-muted">{item.how}</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function HelpGuide() {
  const t = useT();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={t("Yardım")}
        aria-label={t("Yardım")}
        className="inline-flex h-9 w-9 items-center justify-center rounded-full text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground"
      >
        <CircleHelp aria-hidden="true" className="h-5 w-5" />
      </button>
      {open && <HelpDialog onClose={() => setOpen(false)} />}
    </>
  );
}
