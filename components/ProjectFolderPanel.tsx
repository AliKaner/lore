"use client";

import type { KeyboardEvent, PointerEvent, ReactNode } from "react";
import { ArrowLeftRight, Maximize2, Minimize2, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen } from "lucide-react";
import { useI18n } from "@/lib/i18n";

const STEP = 16;
const iconButton =
  "h-7 w-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent";

// The folders side panel: a header with its own collapse and dock-side controls, a slim rail when
// collapsed, and a width handle on the edge facing the content. Layout columns live in the parent.
export default function ProjectFolderPanel({
  open,
  side,
  width,
  min,
  max,
  onOpen,
  onSide,
  onResize,
  onResizeEnd,
  view,
  onView,
  expanded,
  onExpand,
  children,
}: {
  open: boolean;
  side: "left" | "right";
  width: number;
  min: number;
  max: number;
  onOpen: (open: boolean) => void;
  onSide: (side: "left" | "right") => void;
  onResize: (width: number) => void;
  onResizeEnd: (width: number) => void;
  // What the panel shows: the folders, or the map of how the documents link.
  view: "tree" | "map";
  onView: (view: "tree" | "map") => void;
  // Whether the large map is open beside the panel, and the button that opens or closes it.
  expanded: boolean;
  onExpand: (on: boolean) => void;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const right = side === "right";
  const Close = right ? PanelRightClose : PanelLeftClose;
  const Expand = right ? PanelRightOpen : PanelLeftOpen;
  const sticky = "md:sticky md:top-6 md:self-start";
  const order = right ? "md:order-last" : "";

  if (!open) {
    return (
      <aside className={`${sticky} ${order}`} aria-label={t("Klasörler")}>
        <button
          type="button"
          onClick={() => onOpen(true)}
          aria-expanded={false}
          title={t("Klasörleri göster")}
          className="flex h-10 w-full items-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent md:h-auto md:w-10 md:flex-col md:px-0 md:py-3"
        >
          <Expand aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span className="md:[writing-mode:vertical-rl]">{t("Klasörler")}</span>
        </button>
      </aside>
    );
  }

  // Dragging toward the content grows the panel: right for a left dock, left for a right dock.
  function startDrag(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const startWidth = width;
    let latest = startWidth;
    const clamp = (value: number) => Math.min(max, Math.max(min, Math.round(value)));
    const move = (e: globalThis.PointerEvent) => {
      latest = clamp(startWidth + (right ? startX - e.clientX : e.clientX - startX));
      onResize(latest);
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      onResizeEnd(latest);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  }

  function resizeKey(event: KeyboardEvent<HTMLDivElement>) {
    const grow = right ? "ArrowLeft" : "ArrowRight";
    const shrink = right ? "ArrowRight" : "ArrowLeft";
    if (event.key !== grow && event.key !== shrink) return;
    event.preventDefault();
    onResizeEnd(Math.min(max, Math.max(min, width + (event.key === grow ? STEP : -STEP))));
  }

  return (
    <aside className={`relative ${sticky} ${order}`} aria-label={t("Klasörler")}>
      <div className="flex flex-col md:max-h-[calc(100dvh-3rem)]">
        <div className="mb-3 flex items-center justify-between gap-2 border-b border-border pb-2.5">
          <div role="tablist" aria-label={t("Panel görünümü")} className="flex items-center gap-0.5 rounded-lg bg-accent-soft/50 p-0.5">
            {(["tree", "map"] as const).map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={view === id}
                onClick={() => onView(id)}
                className={`h-7 rounded-md px-2.5 text-sm transition-[background-color,color,box-shadow] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent ${view === id ? "bg-surface font-medium text-foreground shadow-sm" : "text-muted hover:text-foreground"}`}
              >
                {id === "tree" ? t("Klasörler") : t("Harita")}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-0.5">
            {view === "map" && (
              <button
                type="button"
                onClick={() => onExpand(!expanded)}
                aria-pressed={expanded}
                title={expanded ? t("Haritayı küçült") : t("Haritayı büyüt")}
                aria-label={expanded ? t("Haritayı küçült") : t("Haritayı büyüt")}
                className={`${iconButton} hidden md:inline-flex ${expanded ? "bg-accent-soft/60 text-foreground" : ""}`}
              >
                {expanded ? <Minimize2 aria-hidden="true" className="h-4 w-4" /> : <Maximize2 aria-hidden="true" className="h-4 w-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => onSide(right ? "left" : "right")}
              title={right ? t("Sola al") : t("Sağa al")}
              aria-label={right ? t("Sola al") : t("Sağa al")}
              className={`${iconButton} hidden md:inline-flex`}
            >
              <ArrowLeftRight aria-hidden="true" className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => onOpen(false)}
              aria-expanded
              title={t("Klasörleri gizle")}
              aria-label={t("Klasörleri gizle")}
              className={`${iconButton} inline-flex`}
            >
              <Close aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="min-h-0 overflow-y-auto">{children}</div>
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={t("Klasör paneli genişliği")}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={width}
        tabIndex={0}
        onPointerDown={startDrag}
        onKeyDown={resizeKey}
        className={`absolute top-0 hidden h-full w-3 cursor-col-resize touch-none md:block ${right ? "-left-5" : "-right-5"} after:absolute after:inset-y-0 after:left-1/2 after:w-px after:bg-transparent after:transition-colors hover:after:bg-accent focus-visible:after:bg-accent focus-visible:outline-none`}
      />
    </aside>
  );
}
