"use client";

import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { Genre, WritingKind } from "@/convex/writingKinds";
import type { BookModel } from "@/convex/shelfStyle";
import { materialFor, swatchFor } from "@/components/BookCover";
import { useWritingKinds } from "@/lib/localized";

type Props = {
  book: { title: string; kind?: WritingKind; genre?: Genre; coverStorageId?: Id<"_storage"> };
  model: BookModel;
  className?: string;
};

// A longer title is set smaller; past five lines it is cut.
const size = (title: string) => (title.length > 48 ? "text-[9.5cqw]" : title.length > 22 ? "text-[11cqw]" : "text-[13.5cqw]");

// A book as its owner chose to have it bound. An uploaded picture is the whole
// front; otherwise the model draws the title.
export default function ShelfCover({ book, model, className = "" }: Props) {
  const url = useQuery(api.files.getUrl, book.coverStorageId ? { storageId: book.coverStorageId } : "skip");
  const kind = useWritingKinds()[book.kind ?? "book"].label;
  const swatch = swatchFor(materialFor(book.kind, book.genre), book.title);
  const title = (extra: string) => (
    <span className={`line-clamp-5 hyphens-auto font-display leading-[1.12] [overflow-wrap:anywhere] ${size(book.title)} ${extra}`}>{book.title}</span>
  );
  const label = <span className="text-[6cqw] uppercase tracking-[0.22em] opacity-80">{kind}</span>;

  return (
    <div
      role="img"
      aria-label={book.title}
      title={book.title}
      className={`@container relative aspect-[2/3] overflow-hidden rounded-l-[3px] rounded-r-lg shadow-[0_1px_2px_rgba(15,25,57,0.2),0_22px_32px_-20px_rgba(15,25,57,0.55)] ${className}`}
      style={{ background: swatch.bg, color: swatch.ink }}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover object-top" />
      ) : model === "leather" ? (
        <>
          <span aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(120%_90%_at_60%_20%,rgba(255,255,255,0.14),transparent_55%,rgba(0,0,0,0.3))]" />
          {["top-[9%]", "top-[13%]", "bottom-[9%]", "bottom-[13%]"].map((at) => (
            <span key={at} aria-hidden="true" className={`absolute inset-x-0 h-px bg-[#d9b36c] ${at}`} />
          ))}
          <span className="absolute inset-y-[18%] left-[14%] right-[8%] flex flex-col items-center justify-center gap-[7cqw] text-center text-[#e8c987]">
            {title("")}
            <span aria-hidden="true" className="text-[8cqw]">◆</span>
            {label}
          </span>
        </>
      ) : model === "modern" ? (
        <span className="absolute inset-y-[8cqw] left-[16cqw] right-[9cqw] flex flex-col justify-between">
          <span aria-hidden="true" className="h-[3cqw] w-[20cqw]" style={{ background: swatch.rule }} />
          {title("!text-[15cqw] font-medium")}
          {label}
        </span>
      ) : model === "label" ? (
        <>
          <span aria-hidden="true" className="absolute inset-0 opacity-[0.12] [background-image:repeating-linear-gradient(0deg,currentColor_0_1px,transparent_1px_3px),repeating-linear-gradient(90deg,currentColor_0_1px,transparent_1px_3px)]" />
          <span className="absolute left-[17%] right-[10%] top-[18%] flex min-h-[46%] flex-col items-center justify-center gap-[5cqw] rounded-[2px] bg-[#f8f3e4] px-[6cqw] py-[7cqw] text-center text-[#241c0c] shadow-md">
            {label}
            {title("!text-[10cqw]")}
          </span>
        </>
      ) : (
        <span className="absolute inset-y-[7cqw] left-[14cqw] right-[7cqw] flex flex-col items-center justify-between border py-[9cqw] text-center" style={{ borderColor: swatch.rule }}>
          {label}
          {title("px-[4cqw]")}
          <span aria-hidden="true" className="h-px w-[18cqw] shrink-0" style={{ background: swatch.rule }} />
        </span>
      )}
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[8%] bg-[linear-gradient(90deg,rgba(0,0,0,0.32),rgba(0,0,0,0.06)_70%,rgba(255,255,255,0.22))]" />
    </div>
  );
}
