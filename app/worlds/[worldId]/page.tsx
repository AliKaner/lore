"use client";

import { ContentBadges } from "@/components/AdultGate";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { buttonPrimary, buttonSecondary, buttonSmall, inputBase, pageWide, pageY, pillActive, pillInactive } from "@/lib/ui";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { ENTITY_KIND_ORDER, type EntityKind } from "@/convex/entityKinds";
import { useEntityKinds } from "@/lib/localized";
import { KindGlyph } from "@/components/entity/shared";
import Select from "@/components/Select";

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
  const packIntoBook = useMutation(api.entities.attachWorldToBook);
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
  const [packBook, setPackBook] = useState("");
  const [packKinds, setPackKinds] = useState<EntityKind[]>([]);
  const [packInner, setPackInner] = useState(false);

  if (world === undefined) return <main className={`${pageWide} ${pageY} text-muted`}>{t("Yükleniyor…")}</main>;
  if (world === null) return <main className={`${pageWide} ${pageY}`}><p>{t("Dünya bulunamadı")}</p></main>;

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

  // The whole world, or just the chosen kinds of it, into one writing.
  async function pack() {
    if (!packBook) return;
    try {
      const result = await packIntoBook({ worldId, bookId: packBook as Id<"books">, kinds: packKinds.length > 0 ? packKinds : undefined, withInner: packInner });
      showToast(result.added === 0 ? t("Eklenecek yeni kayıt yoktu.") : t("{n} kayıt kitaba eklendi.", { n: result.added }));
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
    <main className={`${pageWide} ${pageY}`}>
      <div className="flex items-center justify-between gap-3">
        <Link href="/worlds" className="link-draw min-w-0 truncate text-sm text-muted hover:text-foreground">← {t("Dünyaların")}</Link>
        <Link href={`/world/timeline?world=${worldId}`} className={`${buttonSecondary} ${buttonSmall}`}>{t("Bu dünyanın zaman çizelgesi")}</Link>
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
      <section className="mt-8 rounded-2xl border border-border bg-surface p-6 sm:p-8">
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

      <section className="mt-8 rounded-2xl border border-border bg-surface p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("İç içe dünyalar")}</p>
        <label className="mt-3 block text-sm text-muted">
          {t("Bu dünya hangi dünyanın içinde?")}
          <Select
            value={world.path[world.path.length - 1]?._id ?? ""}
            onChange={(event) => void save({ parentWorldId: (event.target.value || null) as Id<"worlds"> | null })}
            aria-label={t("Üst dünya")}
            className={`${inputBase} mt-1.5 block !h-10 max-w-sm !bg-background !py-0 text-foreground`}
          >
            <option value="">{t("Hiçbirinin — en üst dünya")}</option>
            {(allWorlds ?? []).filter((other) => other._id !== worldId).map((other) => (
              <option key={other._id} value={other._id}>{other.title}</option>
            ))}
          </Select>
        </label>
        <div className="mt-5">
          <p className="text-sm text-muted">{t("Bu dünyanın içindeki dünyalar")}</p>
          <ul className="mt-3 flex flex-wrap gap-2.5">
            {world.children.map((child) => (
              <li key={child._id}><Link href={`/worlds/${child._id}`} className={pillInactive}>{child.title}</Link></li>
            ))}
            {world.children.length === 0 && <li className="text-sm text-muted">{t("Henüz iç dünya yok.")}</li>}
          </ul>
          <form onSubmit={(event) => void createChild(event)} className="mt-4 flex max-w-sm items-center gap-2.5">
            <input value={childName} onChange={(event) => setChildName(event.target.value)} placeholder={t("Yeni iç dünyanın adı")} className={`${inputBase} min-w-0 flex-1 !h-10 !bg-background !py-0`} />
            <button type="submit" disabled={!childName.trim()} className={`${buttonPrimary} ${buttonSmall}`}>{t("Ekle")}</button>
          </form>
        </div>
      </section>

      <div className="mt-8 grid gap-6 sm:gap-8 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Kitaplar")}</p><h2 className="mt-1 font-display text-2xl">{t("Bu dünyadaki kitaplar")}</h2></div>
            {availableBooks.length > 0 && <Select value="" onChange={(event) => { if (event.target.value) void attachBook({ worldId, bookId: event.target.value as Id<"books"> }); }} aria-label={t("Kitap bağla")} className={`${inputBase} !h-10 !w-auto max-w-[10rem] shrink-0 !border-dashed !bg-transparent !px-3 !py-0`}><option value="">{t("+ Kitap bağla")}</option>{availableBooks.map((book) => <option key={book._id} value={book._id}>{book.title}</option>)}</Select>}
          </div>
          <ul data-stagger className="mt-5 space-y-2.5">
            {world.books.map((book) => <li key={book._id} className="flex items-center gap-3 rounded-lg border border-border/70 px-3 py-2"><Link href={`/book/${book._id}`} className="flex min-w-0 flex-1 items-center gap-2 hover:text-accent"><span className="truncate">{book.title}</span><ContentBadges adult={book.adult} smut={book.smut} /></Link><button type="button" onClick={() => void detachBook({ worldId, bookId: book._id })} className="shrink-0 whitespace-nowrap rounded-lg px-1.5 py-0.5 text-xs text-muted hover:bg-accent-soft/60 hover:text-foreground">{t("çıkar")}</button></li>)}
            {world.books.length === 0 && <li className="text-sm text-muted">{t("Bu dünyaya henüz kitap bağlanmadı.")}</li>}
          </ul>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5 sm:p-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Dünya kayıtları")}</p>
          <h2 className="mt-1 font-display text-2xl">{t("Kitaplar arasında ortak karakterler")}</h2>
          <form onSubmit={(event) => void createCharacter(event)} className="mt-5 flex items-center gap-2.5">
            <Select value={newKind} onChange={(event) => setNewKind(event.target.value as EntityKind)} aria-label={t("Kayıt türü")} className={`${inputBase} !h-10 !w-auto shrink-0 !bg-background !py-0`}>{ENTITY_KIND_ORDER.map((kind) => <option key={kind} value={kind}>{kinds[kind].label}</option>)}</Select>
            <input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder={kinds[newKind].namePlaceholder} className={`${inputBase} min-w-0 flex-1 !h-10 !bg-background !py-0`} />
            <button type="submit" disabled={!newName.trim()} className={buttonPrimary}>{t("Ekle")}</button>
          </form>
          {availableEntities.length > 0 && <Select value="" onChange={(event) => { if (event.target.value) void attachEntity({ worldId, entityId: event.target.value as Id<"entities"> }); }} aria-label={t("Kayıt bağla")} className={`${inputBase} mt-3 !h-10 !border-dashed !bg-transparent !py-0`}><option value="">{t("Mevcut kayıtlardan bağla")}</option>{availableEntities.map((entity) => <option key={entity._id} value={entity._id}>{entity.name}</option>)}</Select>}
          <ul data-stagger className="mt-5 grid gap-2.5 sm:grid-cols-2">
            {world.entities.map((entity) => <li key={entity._id} className="flex items-center gap-2.5 rounded-lg border border-border/70 px-3 py-2"><KindGlyph kind={entity.kind as EntityKind} /><Link href={`/world/${entity._id}`} className="min-w-0 flex-1 truncate hover:text-accent">{entity.name}</Link><button type="button" onClick={() => void detachEntity({ worldId, entityId: entity._id })} className="shrink-0 whitespace-nowrap rounded-lg px-1.5 py-0.5 text-xs text-muted hover:bg-accent-soft/60 hover:text-foreground">{t("çıkar")}</button></li>)}
            {world.entities.length === 0 && <li className="text-sm text-muted">{t("Bu dünyaya henüz karakter veya kayıt bağlanmadı.")}</li>}
          </ul>
        </section>
      </div>

      <section className="mt-8 rounded-2xl border border-border bg-surface p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">{t("Paket")}</p>
        <h2 className="mt-1 font-display text-2xl">{t("Kayıtları bir kitaba paketle")}</h2>
        <p className="mt-2 max-w-2xl text-sm text-muted">{t("Bu dünyanın karakterlerini, yerlerini ve diğer kayıtlarını tek seferde bir kitaba ekle. Türleri seçersen yalnızca onlar eklenir.")}</p>
        <div role="group" aria-label={t("Eklenecek türler")} className="mt-4 flex flex-wrap gap-2">
          {ENTITY_KIND_ORDER.filter((kind) => world.entities.some((entity) => entity.kind === kind)).map((kind) => {
            const on = packKinds.includes(kind);
            return (
              <button
                key={kind}
                type="button"
                aria-pressed={on}
                onClick={() => setPackKinds((now) => (on ? now.filter((k) => k !== kind) : [...now, kind]))}
                className={on ? pillActive : pillInactive}
              >
                {kinds[kind].plural}
                <span className="tabular-nums text-muted">{world.entities.filter((entity) => entity.kind === kind).length}</span>
              </button>
            );
          })}
          {world.entities.length === 0 && <p className="text-sm text-muted">{t("Bu dünyaya henüz karakter veya kayıt bağlanmadı.")}</p>}
        </div>
        {packKinds.length === 0 && world.entities.length > 0 && <p className="mt-2 text-xs text-muted">{t("Hiçbiri seçili değil: hepsi eklenir.")}</p>}
        {world.children.length > 0 && (
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={packInner} onChange={(event) => setPackInner(event.target.checked)} className="size-4 accent-[var(--accent)]" />
            {t("İç dünyalarının kayıtları da dahil")}
          </label>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <Select value={packBook} onChange={(event) => setPackBook(event.target.value)} aria-label={t("Hangi kitaba?")} className={`${inputBase} !h-10 !w-auto min-w-[12rem] max-w-xs !bg-background !py-0`}>
            <option value="">{t("Bir kitap seç")}</option>
            {(books ?? []).map((book) => <option key={book._id} value={book._id}>{book.title}</option>)}
          </Select>
          <button type="button" disabled={!packBook || world.entities.length === 0} onClick={() => void pack()} className={buttonPrimary}>{t("Kitaba ekle")}</button>
        </div>
      </section>
    </main>
  );
}
