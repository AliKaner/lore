import { Children, type ReactNode } from "react";
import Link from "next/link";
import type { DeskModel, ShelfModel } from "@/convex/shelfStyle";

const SHELF: Record<ShelfModel, { frame: string; plank: string }> = {
  light: { frame: "", plank: "h-3 border-t border-border-hover bg-[linear-gradient(var(--caramel-soft),transparent)]" },
  wood: {
    frame: "",
    plank: "h-4 bg-[linear-gradient(#b98650,#8a5d31_55%,#6d4724)] shadow-[0_10px_14px_-8px_rgba(60,35,10,0.6)]",
  },
  floating: { frame: "", plank: "h-4" },
  night: { frame: "rounded-2xl bg-[#0f1939] text-[#f6f3e7]", plank: "h-2 bg-[linear-gradient(#e3af64,#8a6430)] shadow-[0_8px_18px_-4px_rgba(227,175,100,0.35)]" },
};

const FILL = [
  [2, "flex sm:hidden"],
  [3, "hidden sm:flex lg:hidden"],
  [5, "hidden lg:flex"],
] as const;

// Books stand in rows; each slot carries its own piece of the plank, so the
// pieces meet and a wrapped shelf has one under every row.
export function Shelf({ model, children }: { model: ShelfModel; children: ReactNode }) {
  const count = Children.count(children);
  return (
    <div className={`grid grid-cols-2 gap-y-8 pb-4 pt-6 sm:grid-cols-3 lg:grid-cols-5 ${SHELF[model].frame}`}>
      {children}
      {/* Bare plank to the end of the last row, at each width's column count. */}
      {FILL.map(([columns, show]) =>
        Array.from({ length: (columns - (count % columns)) % columns }, (_, i) => (
          <div key={`${columns}:${i}`} aria-hidden="true" className={`flex-col justify-end ${show}`}>
            <div className={SHELF[model].plank} />
          </div>
        )),
      )}
    </div>
  );
}

export function ShelfSlot({ model, children }: { model: ShelfModel; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col justify-end">
      <div className="px-3">{children}</div>
      <div aria-hidden="true" className={SHELF[model].plank} />
    </div>
  );
}

const DESK: Record<DeskModel, { box: string; quiet: string }> = {
  card: { box: "border border-border bg-surface", quiet: "text-muted" },
  paper: {
    box: "border border-border bg-surface bg-[repeating-linear-gradient(transparent_0_27px,var(--border)_27px_28px)] border-l-4 border-l-caramel",
    quiet: "text-muted",
  },
  // The quiet buttons take the light ink too.
  ink: { box: "bg-[#0f1939] text-[#f6f3e7] [&_button.text-muted]:!text-[#c5cbe0]", quiet: "text-[#c5cbe0]" },
};

// The picked book's desk: what it is, where it was left, and the way back in.
export function ShelfDesk({
  model,
  title,
  href,
  excerpt,
  meta,
  actions,
}: {
  model: DeskModel;
  title: string;
  href: string;
  excerpt: string;
  meta: ReactNode;
  actions: ReactNode;
}) {
  const look = DESK[model];
  return (
    <div className={`sticky bottom-3 z-20 mt-3 flex flex-col gap-4 rounded-2xl p-5 shadow-[0_18px_40px_-24px_rgba(15,25,57,0.5)] sm:flex-row sm:items-center ${look.box}`}>
      <div className="min-w-0 flex-1">
        <p className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs ${look.quiet} [&_*]:!text-inherit`}>{meta}</p>
        <Link href={href} className="mt-1 line-clamp-2 block font-display text-2xl leading-snug hover:underline">
          {title}
        </Link>
        <p className={`mt-1 line-clamp-2 font-display italic ${look.quiet}`}>{excerpt}</p>
      </div>
      <div className="flex shrink-0 items-center gap-2">{actions}</div>
    </div>
  );
}
