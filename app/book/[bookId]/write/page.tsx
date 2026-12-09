"use client";

import { use, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { ArrowLeft } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import ChapterForm from "@/components/ChapterForm";
import SignInPrompt from "@/components/SignInPrompt";
import Loading from "@/components/Loading";
import NotFoundState from "@/components/NotFoundState";
import { buttonLink, pageNarrow, pageY } from "@/lib/ui";
import { useKindConfig } from "@/lib/localized";
import { useT } from "@/lib/i18n";

function RedirectTo({ href }: { href: string }) {
  const router = useRouter();
  useEffect(() => router.replace(href), [router, href]);
  return <Loading />;
}

export default function NewRootChapterPage({
  params,
}: {
  params: Promise<{ bookId: Id<"books"> }>;
}) {
  const { bookId } = use(params);
  const me = useQuery(api.users.me);
  const book = useQuery(api.books.get, { bookId });
  const t = useT();
  const cfg = useKindConfig(book);

  if (me && book?.kind === "project") {
    // The project lives on the book page, with the site's header and footer.
    return <RedirectTo href={`/book/${bookId}`} />;
  }

  if (me && book) {
    return (
      <ChapterForm
        bookId={bookId}
        kind={book.kind}
        backHref={`/book/${bookId}`}
        backLabel={t("Yazıya dön")}
        eyebrow={cfg.firstUnitCta}
      />
    );
  }

  return (
    <main className={`${pageNarrow} ${pageY}`}>
      <Link href={`/book/${bookId}`} className={`${buttonLink} link-draw inline-flex items-center gap-1.5`}>
        <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" /> {t("Yazıya dön")}
      </Link>
      {me === undefined || book === undefined ? (
        <div className="mt-6">
          <Loading />
        </div>
      ) : me === null ? (
        <SignInPrompt title={t("Yazmaya başlamak için giriş yap")} />
      ) : (
        <NotFoundState />
      )}
    </main>
  );
}
