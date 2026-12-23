"use client";

import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import OwlAvatar from "@/components/OwlAvatar";
import StoredImage from "@/components/StoredImage";
import { useI18n } from "@/lib/i18n";
import { toastErrorMessage, useToast } from "@/components/Toaster";

type Row = {
  id: Id<"users">;
  name: string | null;
  photo: Id<"_storage"> | null;
  yesterday: number;
  today: number;
  week: number;
  isMe: boolean;
};

// Who wrote how much: me and the writers I follow, yesterday, today and over
// the week. Only counts (never text); a writer can switch sharing off.
export default function WritingBoard() {
  const board = useQuery(api.follows.writingBoard);
  const setShare = useMutation(api.goals.setShareWriting);
  const showToast = useToast();
  const { t, num } = useI18n();

  if (!board || board.following === 0) return null;

  const rows: Row[] = [
    ...(board.sharing
      ? [{ id: board.me._id, name: null, photo: board.me.avatarStorageId, yesterday: board.me.yesterday, today: board.me.today, week: board.me.week, isMe: true }]
      : []),
    ...board.people.map((person) => ({
      id: person._id,
      name: person.name,
      photo: person.avatarStorageId,
      yesterday: person.yesterday,
      today: person.today,
      week: person.week,
      isMe: false,
    })),
  ].sort((a, b) => b.week - a.week || b.yesterday - a.yesterday);
  const mostWeek = Math.max(1, ...rows.map((row) => row.week));

  // "@mert wrote 1,000 words yesterday, you wrote 400": the one who wrote most yesterday.
  const leader = board.people.reduce<(typeof board.people)[number] | null>(
    (best, person) => (person.yesterday > (best?.yesterday ?? 0) ? person : best),
    null,
  );
  const leaderName = leader ? (leader.name ? `@${leader.name}` : t("Yazar")) : "";

  async function toggle(share: boolean) {
    try {
      await setShare({ share });
    } catch (err) {
      showToast(toastErrorMessage(err));
    }
  }

  return (
    <section aria-labelledby="writing-board-title" className="mb-10 rounded-2xl border border-border bg-surface p-5 sm:p-6">
      <h2 id="writing-board-title" className="font-display text-2xl">
        {t("Yazma panosu")}
      </h2>
      <p className="mt-1 text-sm text-muted">
        {t("Takip ettiklerin ve sen: kaç kelime yazdınız. Yalnızca sayılar görünür, metinler değil.")}
      </p>

      {leader && (
        <p className="mt-4 rounded-xl bg-accent-soft/50 px-4 py-3 text-sm">
          {board.me.yesterday > 0
            ? t("{name} dün {n} kelime yazdı, sen {me}.", { name: leaderName, n: num(leader.yesterday), me: num(board.me.yesterday) })
            : t("{name} dün {n} kelime yazdı; sen yazmadın.", { name: leaderName, n: num(leader.yesterday) })}
        </p>
      )}

      {rows.length > 0 && (
        <div className="mt-4">
          <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_4.5rem] items-center gap-x-2 px-1 pb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-muted sm:grid-cols-[minmax(0,1fr)_6rem_6rem_6rem]">
            <span />
            <span className="text-right">{t("Dün")}</span>
            <span className="text-right">{t("Bugün")}</span>
            <span className="text-right">{t("7 gün")}</span>
          </div>
          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <li
                key={row.id}
                className={`grid grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_4.5rem] items-center gap-x-2 rounded-lg px-1 py-2.5 sm:grid-cols-[minmax(0,1fr)_6rem_6rem_6rem] ${
                  row.isMe ? "bg-accent-soft/40" : ""
                }`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span aria-hidden="true" className="relative inline-flex h-8 w-8 shrink-0 overflow-hidden rounded-full">
                    <StoredImage storageId={row.photo ?? undefined} alt="" className="h-full w-full" fallback={<OwlAvatar seed={row.id} />} />
                  </span>
                  <div className="min-w-0 flex-1">
                    {row.isMe ? (
                      <span className="block truncate text-sm font-medium">{t("Sen")}</span>
                    ) : (
                      <Link href={`/profile/${row.id}`} className="block truncate text-sm font-medium hover:text-accent">
                        {row.name ? `@${row.name}` : t("Yazar")}
                      </Link>
                    )}
                    <div className="mt-1 h-1 overflow-hidden rounded-full bg-border/70" aria-hidden="true">
                      <div className={`h-full rounded-full ${row.isMe ? "bg-accent" : "bg-caramel"}`} style={{ width: `${Math.round((row.week / mostWeek) * 100)}%` }} />
                    </div>
                  </div>
                </div>
                <span className="text-right text-sm tabular-nums">{num(row.yesterday)}</span>
                <span className="text-right text-sm tabular-nums">{num(row.today)}</span>
                <span className="text-right text-sm font-medium tabular-nums">{num(row.week)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {board.people.length === 0 && (
        <p className="mt-4 text-sm text-muted">{t("Takip ettiklerinden henüz kimse kelime sayısını paylaşmıyor.")}</p>
      )}

      <label className="mt-5 flex cursor-pointer items-center gap-2.5 text-sm text-muted">
        <input
          type="checkbox"
          checked={board.sharing}
          onChange={(event) => void toggle(event.target.checked)}
          className="h-4 w-4 accent-[var(--accent)]"
        />
        {t("Yazdığım kelime sayısını beni takip edenler görsün")}
      </label>
    </section>
  );
}
