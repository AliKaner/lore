"use client";

import { writingLanguage } from "@/lib/locale";
import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { WritingKind } from "@/convex/writingKinds";
import Loading from "@/components/Loading";
import SignInPrompt from "@/components/SignInPrompt";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { guessLanguage, guessSplit, parseFile, splitChapters, textOf, type Parsed, type SplitMode } from "@/lib/importDoc";
import type { BookLanguage } from "@/convex/writingKinds";
import { CREATABLE_KINDS } from "@/lib/writingKinds";
import { useWritingKinds } from "@/lib/localized";
import { useI18n } from "@/lib/i18n";
import { buttonPrimary, buttonSecondary, buttonSmall, groupGap, inputBase, pageStandard, pageY } from "@/lib/ui";
import Select from "@/components/Select";

const MAX_CONTENT = 900_000;
const MAX_TITLE = 200;
const MAX_CHAPTERS = 200;
const MAX_TOTAL_CHARS = 5_000_000;

// Bring a manuscript in: pick a file, see how it splits into chapters,
// adjust, then create the writing. It starts private, chapters published,
// so only the writer sees it until they open it.
export default function ImportPage() {
  const me = useQuery(api.users.me);
  const importBook = useMutation(api.importBook.create);
  const router = useRouter();
  const showToast = useToast();
  const kinds = useWritingKinds();
  const { t, num, locale } = useI18n();
  const input = useRef<HTMLInputElement>(null);

  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<Parsed | null>(null);
  const [reading, setReading] = useState(false);
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<WritingKind>("book");
  const [language, setLanguage] = useState<BookLanguage>(writingLanguage(locale));
  const [mode, setMode] = useState<SplitMode>("none");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [dragging, setDragging] = useState(false);

  const chapters = useMemo(
    () =>
      parsed
        ? splitChapters(parsed, mode, {
            untitled: title.trim() || t("Adsız bölüm"),
            opening: t("Başlangıç"),
            numbered: (n) => t("Bölüm {n}", { n }),
          })
        : [],
    [parsed, mode, title, t],
  );
  const total = chapters.reduce((s, c) => s + c.words, 0);
  const tooLong = chapters.some((c) => c.content.length > MAX_CONTENT);
  // What one import call takes (convex/importBook.ts).
  const tooBig = chapters.length > MAX_CHAPTERS || chapters.reduce((s, c) => s + c.content.length, 0) > MAX_TOTAL_CHARS;

  async function pick(file: File | undefined) {
    if (!file) return;
    setReading(true);
    try {
      const result = await parseFile(file);
      setParsed(result);
      setFileName(file.name);
      setTitle(result.title ?? file.name.replace(/\.[^.]+$/, ""));
      setMode(guessSplit(result.blocks));
      setLanguage(guessLanguage(result.blocks.map(textOf).join(" ")));
    } catch (err) {
      showToast(t(err instanceof Error ? err.message : "Dosya okunamadı."));
    } finally {
      setReading(false);
    }
  }

  async function run() {
    if (!parsed || chapters.length === 0 || tooLong || tooBig) return;
    setProgress({ done: 0, total: chapters.length });
    try {
      // One call makes the book and every chapter, or nothing at all.
      const bookId = await importBook({
        title: title.trim() || t("Adsız yazı"),
        kind,
        language,
        chapters: chapters.map((c) => ({ title: c.title.slice(0, MAX_TITLE), content: c.content })),
      });
      showToast(t("{n} bölüm içe aktarıldı.", { n: num(chapters.length) }), "success");
      router.push(`/book/${bookId}`);
    } catch (err) {
      showToast(toastErrorMessage(err));
      setProgress(null);
    }
  }

  if (me === undefined) {
    return (
      <main className={`${pageStandard} ${pageY}`}>
        <Loading />
      </main>
    );
  }
  if (me === null) return <SignInPrompt title={t("İçe aktarmak için giriş yap")} />;

  const field = `${inputBase} mt-1.5`;
  const modes: { value: SplitMode; label: string }[] = [
    { value: "h1", label: t("Ana başlıklardan (Başlık 1)") },
    { value: "h2", label: t("Alt başlıklardan da (Başlık 2)") },
    { value: "pattern", label: t("“Bölüm 1” gibi satırlardan") },
    { value: "none", label: t("Bölme, tek bölüm olsun") },
  ];

  return (
    <main className={`${pageStandard} ${pageY}`}>
      <Link href="/new" className="link-draw text-sm text-muted hover:text-foreground">
        ← {t("Yeni yazı")}
      </Link>
      <h1 className="mt-4 font-display text-5xl tracking-tight">{t("Elindeki metni getir")}</h1>
      <p className="mt-3 max-w-xl text-muted">
        {t("Word (.docx), Markdown (.md) ya da düz metin (.txt). Google Docs'tan “Dosya → İndir → Microsoft Word” ile alabilirsin. Dosya bilgisayarında okunur; sen onaylayana kadar hiçbir şey yüklenmez.")}
      </p>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void pick(e.dataTransfer.files[0]);
        }}
        className={`${groupGap} flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
          dragging ? "border-accent bg-accent-soft/40" : "border-border bg-surface"
        }`}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true" className="h-8 w-8 text-caramel" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
          <path d="M14 3v5h5M12 18v-6M9 15l3-3 3 3" />
        </svg>
        <p className="text-sm">
          {reading ? t("Okunuyor…") : fileName ? fileName : t("Dosyanı buraya bırak")}
        </p>
        <button type="button" onClick={() => input.current?.click()} className={`${buttonSecondary} ${buttonSmall}`}>
          {fileName ? t("Başka dosya seç") : t("Dosya seç")}
        </button>
        <input
          ref={input}
          type="file"
          accept=".docx,.md,.markdown,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain"
          className="hidden"
          onChange={(e) => void pick(e.target.files?.[0])}
        />
      </div>

      {parsed && (
        <>
          <div className={`${groupGap} grid gap-x-4 gap-y-5 sm:grid-cols-2`}>
            <label className="text-sm sm:col-span-2">
              {t("Yazının adı")}
              <input value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
            </label>
            <label className="text-sm">
              {t("Türü")}
              <Select value={kind} onChange={(e) => setKind(e.target.value as WritingKind)} className={field}>
                {CREATABLE_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {kinds[k].label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="text-sm">
              {t("Dili")}
              <Select value={language} onChange={(e) => setLanguage(e.target.value as BookLanguage)} className={field}>
                <option value="tr">Türkçe</option>
                <option value="en">English</option>
              </Select>
            </label>
            <label className="text-sm">
              {t("Bölümlere nasıl ayrılsın?")}
              <Select value={mode} onChange={(e) => setMode(e.target.value as SplitMode)} className={field}>
                {modes.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </Select>
            </label>
          </div>

          <section className={groupGap}>
            <h2 className="flex items-baseline justify-between border-b border-border pb-2 font-display text-2xl">
              {t("{n} bölüm", { n: num(chapters.length) })}
              <span className="font-sans text-sm text-muted">{t("{n} kelime", { n: num(total) })}</span>
            </h2>
            <ol className="mt-2 max-h-[22rem] divide-y divide-border overflow-y-auto">
              {chapters.map((c, i) => (
                <li key={i} className="flex items-baseline gap-3 py-2 text-sm">
                  <span className="w-8 shrink-0 tabular-nums text-muted">{num(i + 1)}.</span>
                  <span className="min-w-0 flex-1 truncate">{c.title}</span>
                  <span className={`shrink-0 tabular-nums ${c.content.length > MAX_CONTENT ? "text-red-700" : "text-muted"}`}>
                    {t("{n} kelime", { n: num(c.words) })}
                  </span>
                </li>
              ))}
            </ol>
            {tooLong && (
              <p className="mt-2 text-sm text-red-700 dark:text-red-300">
                {t("Bir bölüm tek seferde alınamayacak kadar uzun. Başka bir ayırma biçimi seç.")}
              </p>
            )}
            {tooBig && (
              <p className="mt-2 text-sm text-red-700 dark:text-red-300">
                {t("Bu dosya tek seferde alınamayacak kadar büyük: en fazla 200 bölüm ve 5 milyon karakter. Daha az bölüme ayır ya da dosyayı böl.")}
              </p>
            )}
          </section>

          <div className={`${groupGap} flex flex-wrap items-center justify-between gap-x-6 gap-y-4 rounded-2xl border border-border bg-surface px-5 py-4`}>
            <p className="max-w-sm text-sm text-muted">
              {t("Yazı gizli olarak oluşturulur: bölümler hazır ama yalnızca sen görürsün. Okurlara açmak istediğinde yazının ayarlarından açarsın.")}
            </p>
            <button
              type="button"
              disabled={progress !== null || chapters.length === 0 || tooLong || tooBig}
              onClick={() => void run()}
              className={buttonPrimary}
            >
              {progress
                ? t("Aktarılıyor… {done}/{total}", { done: num(progress.done), total: num(progress.total) })
                : t("{n} bölümü içe aktar", { n: num(chapters.length) })}
            </button>
          </div>
        </>
      )}
    </main>
  );
}
