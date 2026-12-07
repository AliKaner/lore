"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { buttonPrimary } from "@/lib/ui";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import SignInPrompt from "@/components/SignInPrompt";
import { useI18n } from "@/lib/i18n";

export default function WorldsPage() {
  const { t } = useI18n();
  const router = useRouter();
  const me = useQuery(api.users.me);
  const worlds = useQuery(api.worlds.listMine, me ? {} : "skip");
  const create = useMutation(api.worlds.create);
  const showToast = useToast();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [adding, setAdding] = useState(false);

  if (me === null) return <SignInPrompt title={t("Dünyalarını görmek için giriş yap")} />;
  const titleOf = new Map((worlds ?? []).map((world) => [world._id, world.title]));

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!title.trim()) return;
    try {
      const worldId = await create({ title, description: description || undefined });
      router.push(`/worlds/${worldId}`);
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <Link href="/world" className="text-sm text-muted hover:text-foreground">← {t("Karakterler")}</Link>
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-caramel">{t("Büyük sarmallar")}</p>
          <h1 className="mt-2 font-display text-5xl tracking-tight">{t("Dünyaların")}</h1>
          <p className="mt-3 max-w-xl text-muted">{t("Kitaplarını, karakterlerini ve zaman çizelgelerini daha büyük dünyalarda bir araya getir. Her kitap tek başına da yaşayabilir.")}</p>
        </div>
        {!adding && <button type="button" onClick={() => setAdding(true)} className={`${buttonPrimary} rounded-xl`}>{t("+ Dünya oluştur")}</button>}
      </div>

      {adding && (
        <form onSubmit={submit} className="mt-8 rounded-2xl border border-border bg-surface p-5">
          <input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t("Dünya adı") } className="w-full bg-transparent font-display text-3xl outline-none placeholder:text-muted/50" />
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder={t("Bu dünya hangi kitapları ve hikâyeleri kapsıyor?")} rows={3} className="mt-3 w-full resize-y bg-transparent text-sm leading-relaxed outline-none placeholder:text-muted/50" />
          <div className="mt-4 flex gap-2">
            <button type="submit" disabled={!title.trim()} className={`${buttonPrimary} disabled:opacity-50`}>{t("Oluştur")}</button>
            <button type="button" onClick={() => setAdding(false)} className="rounded-full px-4 py-2 text-sm text-muted hover:text-foreground">{t("Vazgeç")}</button>
          </div>
        </form>
      )}

      {worlds === undefined ? <p className="mt-10 text-muted">{t("Yükleniyor…")}</p> : worlds.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-border px-6 py-14 text-center text-muted">{t("Henüz bir dünya oluşturmadın.")}</div>
      ) : (
        <ul className="mt-10 grid gap-4 sm:grid-cols-2">
          {worlds.map((world) => (
            <li key={world._id}>
              <Link href={`/worlds/${world._id}`} className="group block rounded-2xl border border-border bg-surface p-5 transition-colors hover:border-accent">
                {world.parentId && titleOf.get(world.parentId) && <p className="mb-1 text-xs text-muted">{titleOf.get(world.parentId)} ›</p>}
                <h2 className="font-display text-2xl group-hover:text-accent">{world.title}</h2>
                {world.description && <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">{world.description}</p>}
                <p className="mt-5 text-xs text-muted">{t("{books} kitap · {entities} kayıt", { books: world.bookCount, entities: world.entityCount })}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
