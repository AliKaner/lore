"use client";

import { use, type CSSProperties } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "convex/react";
import { ArrowLeft } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ChapterReader } from "@/components/ChapterReader";
import Loading from "@/components/Loading";
import NotFoundState from "@/components/NotFoundState";
import { chaptersIn } from "@/lib/exportFormats";
import { useWritingKinds } from "@/lib/localized";
import { useT } from "@/lib/i18n";
import { buttonPrimary, buttonSmall, pageNarrow, pageY } from "@/lib/ui";
import { editorialFont, useEditorialSettings } from "@/lib/editorial";
import { usePaperChoice } from "@/lib/paper";

function Ornament() {
  return (
    <svg viewBox="0 0 120 18" aria-hidden="true" className="mx-auto my-8 h-4 w-28 text-caramel print:my-5">
      <path d="M4 9h38M78 9h38M49 9c5-7 8-7 11 0-3 7-6 7-11 0Z" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="60" cy="9" r="2.2" fill="currentColor" />
    </svg>
  );
}

// A book-like, print-ready page: a title page, then each chapter on its own
// page. The browser's "Save as PDF" turns it into the PDF export.
export default function PrintPage({ params }: { params: Promise<{ bookId: Id<"books"> }> }) {
  const { bookId } = use(params);
  const search = useSearchParams();
  // `kapsam=tum` is the old Turkish link; still honoured.
  const scope = search.get("scope") === "all" || search.get("kapsam") === "tum" ? "all" : "main";
  const data = useQuery(api.exports.bookForExport, { bookId });
  const t = useT();
  const kinds = useWritingKinds();
  const [editorial] = useEditorialSettings();
  const [paper] = usePaperChoice();

  if (data === undefined) {
    return (
      <main className={`${pageNarrow} ${pageY}`}>
        <Loading />
      </main>
    );
  }
  if (data === null) {
    return (
      <main className={`${pageNarrow} ${pageY}`}>
        <NotFoundState />
      </main>
    );
  }

  const chapters = chaptersIn(data, scope);
  const kind = kinds[data.book.kind]?.label;
  const printStyle = {
    "--editorial-body-font": editorialFont(editorial.bodyFont),
    "--editorial-title-font": editorialFont(editorial.titleFont),
    "--editorial-font-size": `${editorial.fontSize}pt`,
    "--editorial-line-height": editorial.lineHeight,
    "--editorial-title-size": `${editorial.titleSize}em`,
  } as CSSProperties;
  const pageStyle = paper
    ? `@media print { @page { size: ${paper.width}mm ${paper.height}mm; margin: ${paper.marginTop}mm ${paper.marginX}mm ${paper.marginBottom}mm; } }`
    : "";

  return (
    <div className="print-book bg-background print:bg-white" style={printStyle}>
      {pageStyle && <style>{pageStyle}</style>}
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-surface/90 px-4 py-3 backdrop-blur print:hidden sm:px-6">
        <Link href={`/book/${bookId}`} className="link-draw inline-flex items-center gap-1.5 text-sm text-muted transition-colors hover:text-foreground">
          <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /> {t("Yazıya dön")}
        </Link>
        <p className="hidden text-sm text-muted sm:block">
          {t("Yazdır penceresinde hedef olarak “PDF olarak kaydet”i seç.")}
        </p>
        <button
          type="button"
          onClick={() => window.print()}
          className={`${buttonPrimary} ${buttonSmall}`}
        >
          {t("PDF olarak kaydet")}
        </button>
      </div>

      <div className="mx-auto my-10 max-w-[44rem] bg-surface px-10 py-16 shadow-[0_30px_80px_-50px_rgba(15,25,57,0.5)] print:m-0 print:max-w-none print:bg-white print:p-0 print:shadow-none sm:px-16">
        <section className="print-title-page flex min-h-[60vh] flex-col items-center justify-center text-center print:min-h-[85vh]">
          {data.book.coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={data.book.coverUrl} alt={t("Kitap kapağı")} className="mb-8 h-40 w-28 rounded-sm object-cover shadow-[0_18px_30px_-18px_rgba(15,25,57,0.7)] print:h-48 print:w-32" />
          )}
          {kind && <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sapphire">{kind}</p>}
          <h1 className="mt-4 text-5xl leading-tight" style={{ fontFamily: "var(--editorial-title-font)", fontSize: "var(--editorial-title-size)" }}>{data.book.title}</h1>
          <span aria-hidden="true" className="mt-6 h-2 w-2 rotate-45 bg-caramel" />
          {data.book.description && (
            <p className="mt-6 max-w-md text-lg italic text-muted" style={{ fontFamily: "var(--editorial-body-font)" }}>{data.book.description}</p>
          )}
        </section>

        {chapters.map((chapter, index) => (
          <section key={chapter._id} className={`print-chapter mt-24 print:mt-0 ${editorial.chapterBreak === "page" && index > 0 ? "chapter-page-break" : ""}`}>
            {editorial.openingOrnament && <Ornament />}
            <h2 className="mb-10 text-center" style={{ fontFamily: "var(--editorial-title-font)", fontSize: "var(--editorial-title-size)" }}>
              {!chapter.onMainLine && <span className="block text-xs uppercase tracking-[0.18em] text-muted">{t("Dal")}</span>}
              {chapter.title}
            </h2>
            <div className="editorial-copy text-[1.05rem] [text-align:justify] [hyphens:auto]" lang="tr">
              <ChapterReader content={chapter.content} />
            </div>
            {editorial.closingOrnament && <Ornament />}
          </section>
        ))}

      </div>
    </div>
  );
}
