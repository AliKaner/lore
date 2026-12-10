"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { Genre, WritingKind } from "@/convex/writingKinds";

// A cover's "material" says how it's bound, independent of its color: a
// leather-bound novel, a cloth story, a stitched paper chapbook, a folded
// newspaper, a flat gig-poster sleeve for lyrics, or a dark foil jacket for
// sci-fi. Each reads as a different physical object on the shelf, not just
// a different color.
export type Material = "leather" | "cloth" | "paper" | "newsprint" | "poster" | "foil";

const KIND_MATERIAL: Record<WritingKind, Material> = {
  book: "leather",
  story: "cloth",
  poetry: "paper",
  essay: "paper",
  journal: "paper",
  diary: "paper",
  project: "cloth",
  column: "newsprint",
  interview: "newsprint",
  lyrics: "poster",
};

export type Swatch = { bg: string; ink: string; rule: string; spine: string; edge: string };

// One palette per material: jewel-toned leather, muted textile cloth, warm
// paper stocks, grayish newsprint with an ink "flag" color, and bold poster
// solids. `spine` shades the bound edge; `edge` tints the page edge.
const PALETTES: Record<Material, Swatch[]> = {
  leather: [
    { bg: "#0f1939", ink: "#f6f3e7", rule: "#e3af64", spine: "#080f26", edge: "#efe8d4" },
    { bg: "#26428b", ink: "#f6f3e7", rule: "#faebd7", spine: "#1b3269", edge: "#f3ecd9" },
    { bg: "#5b2333", ink: "#faebd7", rule: "#e3af64", spine: "#411925", edge: "#f1e6d9" },
    { bg: "#2f4a3a", ink: "#f1ead8", rule: "#d9c38f", spine: "#223627", edge: "#ece3cf" },
    { bg: "#4a2f52", ink: "#f3ece0", rule: "#caa7d9", spine: "#34212c", edge: "#efe7ec" },
    { bg: "#e3af64", ink: "#0f1939", rule: "#0f1939", spine: "#c6943f", edge: "#fbf6ea" },
  ],
  cloth: [
    { bg: "#1f5f5b", ink: "#f3f7f3", rule: "#e8c77e", spine: "#163f3d", edge: "#eef4ee" },
    { bg: "#8a4a52", ink: "#f6eeec", rule: "#e3c9a8", spine: "#62343b", edge: "#f3ebe8" },
    { bg: "#3c5a73", ink: "#eef2f5", rule: "#e0b97e", spine: "#2a4152", edge: "#eceff1" },
    { bg: "#5c6b3f", ink: "#f2f1e4", rule: "#d9c38f", spine: "#434e2d", edge: "#eceee0" },
    { bg: "#9c6b2e", ink: "#fbf3e4", rule: "#f0ddb3", spine: "#704c20", edge: "#f6ece0" },
    { bg: "#4a4642", ink: "#f2efe9", rule: "#c9a86a", spine: "#302d2a", edge: "#ece9e3" },
  ],
  paper: [
    { bg: "#f6f1e4", ink: "#2c2416", rule: "#b9a269", spine: "#b9a269", edge: "#fffdf7" },
    { bg: "#f3e7e1", ink: "#3a2a28", rule: "#c98b73", spine: "#c98b73", edge: "#fdf8f6" },
    { bg: "#e9efe3", ink: "#2d3a2a", rule: "#7f9a6d", spine: "#7f9a6d", edge: "#f8fbf5" },
    { bg: "#e6ebf2", ink: "#273142", rule: "#6f84ab", spine: "#6f84ab", edge: "#f7f9fc" },
    { bg: "#ece0c8", ink: "#3b2f1c", rule: "#9c7a3c", spine: "#9c7a3c", edge: "#faf5e9" },
  ],
  newsprint: [
    { bg: "#e9e6de", ink: "#1f1f1f", rule: "#a33b2e", spine: "#1f1f1f", edge: "#f2f0e9" },
    { bg: "#e7e8e6", ink: "#1c1c1c", rule: "#2c4770", spine: "#1c1c1c", edge: "#f1f2f0" },
    { bg: "#eae5da", ink: "#22201a", rule: "#2f5f3f", spine: "#22201a", edge: "#f3efe6" },
    { bg: "#e5e2da", ink: "#201d18", rule: "#6a3b55", spine: "#201d18", edge: "#f0ede6" },
  ],
  poster: [
    { bg: "#d99a2b", ink: "#241c0c", rule: "#241c0c", spine: "#d99a2b", edge: "#d99a2b" },
    { bg: "#1f7a7a", ink: "#f2fbfb", rule: "#f2fbfb", spine: "#1f7a7a", edge: "#1f7a7a" },
    { bg: "#c1503f", ink: "#fdf3ee", rule: "#fdf3ee", spine: "#c1503f", edge: "#c1503f" },
    { bg: "#5b4b8a", ink: "#f4f0fb", rule: "#f4f0fb", spine: "#5b4b8a", edge: "#5b4b8a" },
    { bg: "#8c2f3c", ink: "#f7ece9", rule: "#f7ece9", spine: "#8c2f3c", edge: "#f7ece9" },
  ],
  // A dark, glossy jacket with a neon flag color: sci-fi's own binding,
  // regardless of whether the writing is a book or a story.
  foil: [
    { bg: "#0b0f1a", ink: "#d9f7ff", rule: "#36e2e2", spine: "#05070d", edge: "#eafcff" },
    { bg: "#0d0b1a", ink: "#f1e9ff", rule: "#b968ff", spine: "#05040d", edge: "#f3edff" },
    { bg: "#0a1210", ink: "#d8ffe9", rule: "#28e07a", spine: "#040807", edge: "#e9fff1" },
    { bg: "#140a12", ink: "#ffe3f3", rule: "#ff4fa3", spine: "#0a0509", edge: "#ffeef7" },
  ],
};

export function materialFor(kind?: WritingKind, genre?: Genre): Material {
  if (genre === "sciFi") return "foil";
  return KIND_MATERIAL[kind ?? "book"];
}

export function swatchFor(material: Material, title: string): Swatch {
  let hash = 0;
  for (const ch of title) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  const palette = PALETTES[material];
  return palette[hash % palette.length];
}

// The bound edge and page edge: what makes a cover read as an object with
// sides, not a flat swatch. Leather and cloth get a shaded spine on the
// left and a page edge on the right; paper gets just the page edge (a thin
// stitched booklet); newsprint gets a fold instead of a binding; a poster
// lies flat in its sleeve.
function CoverEdges({ material, swatch }: { material: Material; swatch: Swatch }) {
  const hasSpine = material === "leather" || material === "cloth" || material === "foil";
  const hasPageEdge = hasSpine || material === "paper";
  return (
    <>
      {hasSpine && (
        <>
          <span
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-[9%]"
            style={{ background: `linear-gradient(to right, ${swatch.spine}, transparent)` }}
          />
          <span aria-hidden="true" className="absolute inset-y-0 left-[9%] w-px bg-white/10" />
        </>
      )}
      {hasPageEdge && (
        <span
          aria-hidden="true"
          className="absolute inset-y-[2%] right-0 w-[5%] rounded-r-[2px]"
          style={{
            background: `repeating-linear-gradient(to bottom, ${swatch.edge}, ${swatch.edge} 2px, rgba(0,0,0,0.12) 2px, rgba(0,0,0,0.12) 3px)`,
          }}
        />
      )}
      {material === "newsprint" && (
        <span aria-hidden="true" className="absolute inset-x-0 top-[55%] h-px bg-black/20" />
      )}
      {material === "foil" && (
        <span
          aria-hidden="true"
          className="absolute inset-0 opacity-[0.12] mix-blend-screen"
          style={{ background: "linear-gradient(115deg, transparent 30%, white 48%, transparent 66%)" }}
        />
      )}
    </>
  );
}

function Texture({ material }: { material: Material }) {
  if (material === "leather" || material === "cloth") {
    const spacing = material === "leather" ? "0 1px, transparent 1px 5px" : "0 1px, transparent 1px 4px";
    return (
      <span
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.08]"
        style={{ backgroundImage: `repeating-linear-gradient(45deg, currentColor ${spacing})` }}
      />
    );
  }
  if (material === "paper") {
    return (
      <span
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.1] [background-size:6px_6px] [background-image:radial-gradient(currentColor_0.6px,transparent_0.6px)]"
      />
    );
  }
  if (material === "newsprint") {
    return (
      <span
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.07] [background-image:repeating-linear-gradient(90deg,currentColor_0_1px,transparent_1px_14px)]"
      />
    );
  }
  if (material === "foil") {
    return (
      <span
        aria-hidden="true"
        className="absolute inset-0 opacity-[0.18] [background-size:16px_16px] [background-image:radial-gradient(currentColor_0.7px,transparent_0.7px)]"
      />
    );
  }
  return null;
}

// A book's cover: its picture, or a cover drawn from its title (and author,
// and kind) so no book is ever a blank box. `overlay` lays title and author
// over a picture, as a publisher's series would.
export default function BookCover({
  storageId,
  title,
  author,
  kind,
  genre,
  className,
  placeholder,
  overlay = false,
  priority = false,
}: {
  storageId?: Id<"_storage">;
  title: string;
  author?: string;
  kind?: WritingKind;
  genre?: Genre;
  className?: string;
  // Kept for older callers; the drawn cover replaces the old text box.
  placeholder?: string;
  overlay?: boolean;
  // The cover is the first thing on the page: fetched at once, not when scrolled to.
  priority?: boolean;
}) {
  const url = useQuery(api.files.getUrl, storageId ? { storageId } : "skip");
  const byline = author ?? (placeholder && placeholder !== title ? placeholder : undefined);
  const material = materialFor(kind, genre);
  const swatch = swatchFor(material, title);

  if (url) {
    return (
      <div className={`@container relative overflow-hidden bg-ink ${className ?? ""}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={url}
          alt={title}
          // A book's cover is 2:3; the box it fills decides the size shown.
          width={400}
          height={600}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
          decoding="async"
          className="absolute inset-0 h-full w-full object-cover object-top"
        />
        <CoverEdges material={material} swatch={swatch} />
        {overlay && (
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0b1230]/95 via-[#0b1230]/75 to-transparent px-[8cqw] pb-[8cqw] pt-[22cqw] text-[#f6f3e7]">
            <p className="font-display text-[12cqw] leading-[1.02]">{title}</p>
            {byline && <p className="mt-[3cqw] text-[6.5cqw] uppercase tracking-[0.14em] text-[#e3af64]">{byline}</p>}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      role="img"
      aria-label={title}
      style={{ color: swatch.ink }}
      className={`@container relative overflow-visible ${className ?? ""}`}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-[3%] left-0 w-[13%] -skew-y-[3deg] rounded-l-[0.18em] border-y border-l border-black/20 bg-black/20"
        style={{ backgroundColor: swatch.spine }}
      >
        <span className="absolute inset-y-[8%] left-[22%] w-px bg-white/15" />
      </span>
      <span
        className="absolute inset-y-0 right-0 w-[90%] origin-left overflow-hidden rounded-r-[0.18em] border border-black/20"
        style={{ background: swatch.bg }}
      >
        <Texture material={material} />
        <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[6%] bg-black/15" />
        <span
          aria-hidden="true"
          className="absolute inset-y-[2%] right-0 w-[4%]"
          style={{ background: `repeating-linear-gradient(to bottom, ${swatch.edge}, ${swatch.edge} 2px, rgba(0,0,0,0.12) 2px, rgba(0,0,0,0.12) 3px)` }}
        />
        <span className="relative flex h-full flex-col items-center justify-center px-[10cqw] text-center">
          <span aria-hidden="true" className="mb-[6cqw] h-px w-[30cqw]" style={{ background: swatch.rule }} />
          <span className="font-display text-[13cqw] leading-[1.05] [overflow-wrap:anywhere]">{title}</span>
          <span aria-hidden="true" className="mt-[6cqw] h-px w-[30cqw]" style={{ background: swatch.rule }} />
          {byline && <span className="mt-[5cqw] text-[6cqw] uppercase tracking-[0.16em] opacity-85">{byline}</span>}
        </span>
      </span>
    </div>
  );
}
