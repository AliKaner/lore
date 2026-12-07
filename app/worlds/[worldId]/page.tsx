"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { buttonPrimary } from "@/lib/ui";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { ENTITY_KIND_ORDER, type EntityKind } from "@/convex/entityKinds";
import { useEntityKinds } from "@/lib/localized";
import { KindGlyph } from "@/components/entity/shared";

export default function WorldDetailPage({ params }: { params: Promise<{ worldId: Id<"worlds"> }> }) {
  const { worldId } = use(params);
  const { t } = useI18n();
  const world = useQuery(api.worlds.get, { worldId });
  const books = useQuery(api.books.listMine, {});
  const entities = useQuery(api.entities.listMine, {});
  const update = useMutation(api.worlds.update);
  const attachBook = useMutation(api.worlds.attachBook);
  const detachBook = useMutation(api.worlds.detachBook);
  const attachEntity = useMutation(api.entities.attachToWorld);
  const detachEntity = useMutation(api.entities.detachFromWorld);
  const createEntity = useMutation(api.entities.create);
  const allWorlds = useQuery(api.worlds.listMine, {});
  const createWorld = useMutation(api.worlds.create);
  const router = useRouter();
  const showToast = useToast();
  const kinds = useEntityKinds();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [newKind, setNewKind] = useState<EntityKind>("character");
  const [newName, setNewName] = useState("");
  const [childName, setChildName] = useState("");

  if (world === undefined) return <main className="mx-auto max-w-5xl px-4 py-10 text-muted">{t("Yükleniyor…")}</main>;
  if (world === null) return <main className="mx-auto max-w-5xl px-4 py-10"><p>{t("Dünya bulunamadı")}</p></main>;

  const linkedBookIds = new Set(world.books.map((book) => book._id));
  const linkedEntityIds = new Set(world.entities.map((entity) => entity._id));
  const availableBooks = (books ?? []).filter((book) => !linkedBookIds.has(book._id));
  const availableEntities = (entities ?? []).filter((entity) => !linkedEntityIds.has(entity._id));

  async function save(patch: { title?: string; description?: string; parentWorldId?: Id<"worlds"> | null }) {
    try {
      await update({ worldId, ...patch });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function createCharacter(event: React.FormEvent) {
    event.preventDefault();
    if (!newName.trim()) return;
    try {
      await createEntity({ kind: newKind, name: newName, worldId });
      setNewName("");
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function createChild(event: React.FormEvent) {
    event.preventDefault();
    if (!childName.trim()) return;
    try {
      const child = await createWorld({ title: childName, parentWorldId: worldId });
      setChildName("");
      router.push(`/worlds/${child}`);
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/worlds" className="text-sm text-muted hover:text-foreground">← {t("Dünyaların")}</Link>
        <Link href={`/world/timeline?world=${worldId}`} className="rounded-full border border-border px-4 py-2 text-sm hover:border-accent hover:text-accent">{t("Bu dünyanın zaman çizelgesi")}</Link>
      </div>
      {world.path.length > 0 && (
        <nav aria-label={t("Bağlı olduğu dünyalar")} className="mt-6 flex flex-wrap items-center gap-1.5 text-sm text-muted">
          {world.path.map((above) => (
            <span key={above._id} className="inline-flex items-center gap-1.5">
              <Link href={`/worlds/${above._id}`} className="hover:text-accent">{above.title}</Link>
              <span aria-hidden="true">›</span>
            </span>
          ))}
        </nav>
      )}
      <section className="mt-8 rounded-3xl border border-border bg-surface p-6 sm:p-8">
        <input
          value={title || world.title}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={() => void save({ title: (title || world.title).trim() })}
          className="w-full bg-transparent font-display text-5xl tracking-tight outline-none"
          aria-label={t("Dünya adı")}
        />
        <textarea
          value={description || world.description || ""}
          onChange={(event) => setDescription(event.target.value)}
          onBlur={() => void save({ description: description || world.description || "" })}
          placeholder={t("Bu dünya hangi kitapları ve hikâyeleri kapsıyor?")}
          rows={3}
          className="mt-4 w-full max-w-2xl resize-y bg-transparent text-[17px] leading-relaxed text-muted outline-none placeholder:text-muted/50"
        />
      </section>

      <section className="mt-8 rounded-2xl border border-border bg-surface p-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("İç içe dünyalar")}</p>
        <label className="mt-3 block text-sm text-muted">
          {t("Bu dünya hangi dünyanın içinde?")}
          <select
            value={world.path[world.path.length - 1]?._id ?? ""}
            onChange={(event) => void save({ parentWorldId: (event.target.value || null) as Id<"worlds"> | null })}
            aria-label={t("Üst dünya")}
            className="mt-1 block h-10 w-full max-w-sm rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-accent"
          >
            <option value="">{t("Hiçbirinin — en üst dünya")}</option>
            {(allWorlds ?? []).filter((other) => other._id !== worldId).map((other) => (
              <option key={other._id} value={other._id}>{other.title}</option>
            ))}
          </select>
        </label>
        <div className="mt-5">
          <p className="text-sm text-muted">{t("Bu dünyanın içindeki dünyalar")}</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {world.children.map((child) => (
              <li key={child._id}><Link href={`/worlds/${child._id}`} className="inline-flex rounded-full border border-border px-3 py-1 text-sm hover:border-accent hover:text-accent">{child.title}</Link></li>
            ))}
            {world.children.length === 0 && <li className="text-sm text-muted">{t("Henüz iç dünya yok.")}</li>}
          </ul>
          <form onSubmit={(event) => void createChild(event)} className="mt-3 flex max-w-sm gap-2">
            <input value={childName} onChange={(event) => setChildName(event.target.value)} placeholder={t("Yeni iç dünyanın adı")} className="h-9 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm outline-none focus:border-accent" />
            <button type="submit" disabled={!childName.trim()} className={`${buttonPrimary} h-9 disabled:opacity-50`}>{t("Ekle")}</button>
          </form>
        </div>
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-surface p-5">
          <div className="flex items-start justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Kitaplar")}</p><h2 className="mt-1 font-display text-2xl">{t("Bu dünyadaki kitaplar")}</h2></div>
            {availableBooks.length > 0 && <select value="" onChange={(event) => { if (event.target.value) void attachBook({ worldId, bookId: event.target.value as Id<"books"> }); }} aria-label={t("Kitap bağla")} className="h-9 max-w-[10rem] rounded-full border border-dashed border-border-hover bg-transparent px-2 text-xs outline-none"><option value="">{t("+ Kitap bağla")}</option>{availableBooks.map((book) => <option key={book._id} value={book._id}>{book.title}</option>)}</select>}
          </div>
          <ul className="mt-4 space-y-2">
            {world.books.map((book) => <li key={book._id} className="flex items-center gap-2 rounded-xl border border-border/70 px-3 py-2"><Link href={`/book/${book._id}`} className="min-w-0 flex-1 truncate hover:text-accent">{book.title}</Link><button type="button" onClick={() => void detachBook({ worldId, bookId: book._id })} className="text-xs text-muted hover:text-foreground">{t("çıkar")}</button></li>)}
            {world.books.length === 0 && <li className="text-sm text-muted">{t("Bu dünyaya henüz kitap bağlanmadı.")}</li>}
          </ul>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Dünya kayıtları")}</p>
          <h2 className="mt-1 font-display text-2xl">{t("Kitaplar arasında ortak karakterler")}</h2>
          <form onSubmit={(event) => void createCharacter(event)} className="mt-4 flex flex-wrap gap-2">
            <select value={newKind} onChange={(event) => setNewKind(event.target.value as EntityKind)} aria-label={t("Kayıt türü")} className="h-10 rounded-xl border border-border bg-background px-2 text-sm">{ENTITY_KIND_ORDER.map((kind) => <option key={kind} value={kind}>{kinds[kind].label}</option>)}</select>
            <input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder={kinds[newKind].namePlaceholder} className="h-10 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm outline-none" />
            <button type="submit" disabled={!newName.trim()} className={`${buttonPrimary} h-10 disabled:opacity-50`}>{t("Ekle")}</button>
          </form>
          {availableEntities.length > 0 && <select value="" onChange={(event) => { if (event.target.value) void attachEntity({ worldId, entityId: event.target.value as Id<"entities"> }); }} aria-label={t("Kayıt bağla")} className="mt-3 h-9 w-full rounded-full border border-dashed border-border-hover bg-transparent px-3 text-xs outline-none"><option value="">{t("Mevcut kayıtlardan bağla")}</option>{availableEntities.map((entity) => <option key={entity._id} value={entity._id}>{entity.name}</option>)}</select>}
          <ul className="mt-4 grid gap-2 sm:grid-cols-2">
            {world.entities.map((entity) => <li key={entity._id} className="flex items-center gap-2 rounded-xl border border-border/70 px-3 py-2"><KindGlyph kind={entity.kind as EntityKind} /><Link href={`/world/${entity._id}`} className="min-w-0 flex-1 truncate hover:text-accent">{entity.name}</Link><button type="button" onClick={() => void detachEntity({ worldId, entityId: entity._id })} className="text-xs text-muted hover:text-foreground">{t("çıkar")}</button></li>)}
            {world.entities.length === 0 && <li className="text-sm text-muted">{t("Bu dünyaya henüz karakter veya kayıt bağlanmadı.")}</li>}
          </ul>
        </section>
      </div>
    </main>
  );
}
