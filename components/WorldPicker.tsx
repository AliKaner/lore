"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useT } from "@/lib/i18n";
import Select from "@/components/Select";

export default function WorldPicker({ bookId }: { bookId: Id<"books"> }) {
  const t = useT();
  const linked = useQuery(api.worlds.listForBook, { bookId });
  const worlds = useQuery(api.worlds.listMine, {});
  const attach = useMutation(api.worlds.attachBook);
  const detach = useMutation(api.worlds.detachBook);
  const showToast = useToast();
  const linkedIds = new Set((linked ?? []).map((world) => world._id));
  const available = (worlds ?? []).filter((world) => !linkedIds.has(world._id));
  // "Evren › Gezegen › Ülke" for a world inside others.
  const byId = new Map((worlds ?? []).map((world) => [world._id, world]));
  function pathLabel(id: Id<"worlds">) {
    const parts: string[] = [];
    for (let at = byId.get(id), guard = 0; at && guard < 12; at = at.parentId ? byId.get(at.parentId) : undefined, guard++) parts.unshift(at.title);
    return parts.join(" › ");
  }

  async function add(worldId: Id<"worlds">) {
    try {
      await attach({ worldId, bookId });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  async function remove(worldId: Id<"worlds">) {
    try {
      await detach({ worldId, bookId });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <section className="mt-3 rounded-2xl border border-border/70 bg-background/40 px-3.5 py-3">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
        <span className="text-xs font-medium text-muted">{t("Bağlı dünyalar")}</span>
        {linked?.map((world) => (
          <span key={world._id} className="inline-flex items-center gap-1.5 rounded-full bg-accent-soft px-2.5 py-1 text-xs text-foreground">
            <Link href={`/worlds/${world._id}`} className="hover:text-accent">{world.title}</Link>
            <button type="button" onClick={() => void remove(world._id)} aria-label={t("{title} dünyasından çıkar", { title: world.title })} className="text-muted hover:text-foreground">×</button>
          </span>
        ))}
        {available.length > 0 && (
          <Select data-size="sm" value="" onChange={(event) => { if (event.target.value) void add(event.target.value as Id<"worlds">); }} aria-label={t("Dünyaya bağla")} className="h-8 rounded-lg border border-dashed border-border-hover bg-transparent px-2 text-xs text-muted outline-none transition-colors hover:text-foreground">
            <option value="">{t("+ Dünya ekle")}</option>
            {available.map((world) => <option key={world._id} value={world._id}>{pathLabel(world._id)}</option>)}
          </Select>
        )}
        <Link href="/worlds" className="link-draw text-xs text-accent">{t("Dünyaları yönet")}</Link>
      </div>
      {linked?.length === 0 && available.length === 0 && <p className="mt-1 text-xs text-muted">{t("Henüz dünya yok. Önce bir dünya oluştur.")}</p>}
    </section>
  );
}
