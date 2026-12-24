"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ellipsis } from "lucide-react";
import { useT } from "@/lib/i18n";
import { usePopupPosition } from "@/lib/popupPosition";
import { iconButton } from "@/lib/ui";

const toolRow =
  "flex h-10 w-full items-center gap-3 rounded-lg px-2.5 text-left text-sm transition-colors hover:bg-accent-soft/40 disabled:opacity-50 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0 [&>svg]:text-muted";

export type Tool = { label: string; icon: ReactNode; run: () => void; hint?: string; disabled?: boolean; hidden?: boolean };

// The editor's occasional tools, by name, behind one button.
export default function MoreToolsMenu({ tools }: { tools: Tool[] }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const popupPosition = usePopupPosition(boxRef, open, 256);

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
        title={t("Diğer araçlar")}
        aria-label={t("Diğer araçlar")}
        onClick={() => setOpen((o) => !o)}
        className={`${iconButton} ${open ? "!bg-accent-soft/70 !text-foreground" : ""}`}
      >
        <Ellipsis aria-hidden="true" className="h-4 w-4" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={t("Diğer araçlar")}
          className="menu-pop fixed z-[60] max-h-[calc(100dvh-5rem)] w-[min(16rem,calc(100vw-1rem))] overflow-y-auto rounded-2xl border border-border bg-surface p-1.5 shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]"
          style={{ ...popupPosition, transformOrigin: "100% 0" }}
        >
          {tools
            .filter((tool) => !tool.hidden)
            .map((tool) => (
              <button
                key={tool.label}
                type="button"
                disabled={tool.disabled}
                title={tool.hint}
                onClick={() => {
                  setOpen(false);
                  tool.run();
                }}
                className={toolRow}
              >
                {tool.icon}
                {tool.label}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}
