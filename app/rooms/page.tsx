"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Lock, Users } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import Loading from "@/components/Loading";
import SignInPrompt from "@/components/SignInPrompt";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";

const DESK_SIZE = 120;
const SEAT_SIZE = 34;
const SEAT_PALETTE = ["bg-accent text-accent-contrast", "bg-caramel-strong text-on-caramel", "bg-ink text-on-ink"];
const IDLE_MS = 45_000;

type Member = { isMe: boolean; username: string | null; words: number; startWords: number; lastSeenAt: number };

// A round table, drawn from scratch, with one seat per member placed evenly
// around its rim — the "people sitting at the same desk" the public list
// is for.
function Desk({ members, now }: { members: Member[]; now: number }) {
  const radius = DESK_SIZE / 2;
  return (
    <div className="relative mx-auto" style={{ width: DESK_SIZE, height: DESK_SIZE }}>
      <div
        aria-hidden="true"
        className="absolute inset-0 rounded-full border border-black/10 shadow-[inset_0_6px_16px_-6px_rgba(15,25,57,0.35),0_12px_26px_-16px_rgba(15,25,57,0.45)]"
        style={{ background: "radial-gradient(circle at 34% 28%, var(--caramel-soft), var(--caramel) 72%)" }}
      />
      {members.map((member, i) => {
        const angle = (2 * Math.PI * i) / Math.max(1, members.length) - Math.PI / 2;
        const left = radius + radius * Math.cos(angle) - SEAT_SIZE / 2;
        const top = radius + radius * Math.sin(angle) - SEAT_SIZE / 2;
        const idle = now - member.lastSeenAt > IDLE_MS;
        return (
          <div
            key={i}
            title={member.username ? `@${member.username}` : undefined}
            className={`absolute flex items-center justify-center rounded-full text-xs font-semibold shadow-md ring-2 ring-surface transition-opacity ${
              SEAT_PALETTE[i % SEAT_PALETTE.length]
            } ${idle ? "opacity-50" : ""}`}
            style={{ width: SEAT_SIZE, height: SEAT_SIZE, left, top }}
          >
            {member.username?.[0]?.toLocaleUpperCase("en-US") ?? "?"}
          </div>
        );
      })}
    </div>
  );
}

function RoomCard({
  room,
  now,
  onJoin,
  busy,
}: {
  room: { roomId: Id<"writingRooms">; hasPassword: boolean; members: Member[] };
  now: number;
  onJoin: (roomId: Id<"writingRooms">, password: string) => void;
  busy: boolean;
}) {
  const { t, num } = useI18n();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const alreadyIn = room.members.some((m) => m.isMe);
  const full = room.members.length >= 5;
  const totalWords = room.members.reduce((sum, m) => sum + Math.max(0, m.words - m.startWords), 0);

  function handleClick() {
    if (room.hasPassword && !showPassword) {
      setShowPassword(true);
      return;
    }
    onJoin(room.roomId, password.trim());
  }

  return (
    <li className="flex flex-col items-center gap-3 rounded-2xl border border-border bg-surface p-5 text-center shadow-[0_20px_40px_-28px_rgba(15,25,57,0.4)]">
      <Desk members={room.members} now={now} />
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <Users aria-hidden="true" className="h-3.5 w-3.5 text-muted" />
        {t("{n}/5 kişi", { n: room.members.length })}
        {room.hasPassword && <Lock aria-hidden="true" className="h-3.5 w-3.5 text-muted" />}
      </p>
      <p className="text-xs tabular-nums text-muted">{t("Şu ana dek {n} kelime", { n: num(totalWords) })}</p>
      {showPassword && !alreadyIn && (
        <input
          autoFocus
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={t("Şifre")}
          aria-label={t("Şifre")}
          maxLength={40}
          className="h-9 w-full rounded-full border border-border bg-background px-3 text-center text-sm outline-none focus:border-accent"
        />
      )}
      <button
        type="button"
        disabled={busy || (full && !alreadyIn)}
        onClick={handleClick}
        className="w-full rounded-full bg-accent py-2 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
      >
        {alreadyIn ? t("Masandasın") : full ? t("Masa dolu") : t("Katıl")}
      </button>
    </li>
  );
}

export default function PublicRoomsPage() {
  const me = useQuery(api.users.me);
  const rooms = useQuery(api.rooms.publicRooms, {});
  const joinPublic = useMutation(api.rooms.joinPublic);
  const showToast = useToast();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());

  async function handleJoin(roomId: Id<"writingRooms">, password: string) {
    setBusy(true);
    try {
      await joinPublic({ roomId, words: 0, password: password || undefined });
      showToast(t("Masaya oturdun."), "success");
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="mb-1 font-display text-2xl">{t("Herkese açık odalar")}</h1>
      <p className="mb-6 text-sm text-muted">
        {t("Şu an açık masalardan birine otur; kimse ne yazdığını görmez, yalnızca ilerlemeni.")}
      </p>

      {me === null ? (
        <SignInPrompt title={t("Odalara katılmak için giriş yap")} />
      ) : rooms === undefined ? (
        <Loading label={t("Odalar yükleniyor…")} />
      ) : rooms.length === 0 ? (
        <p className="text-muted">{t("Şu an herkese açık bir oda yok. Kendi odanı açıp herkese açık yapabilirsin.")}</p>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
          {rooms.map((room) => (
            <RoomCard key={room.roomId} room={room} now={now} onJoin={handleJoin} busy={busy} />
          ))}
        </ul>
      )}
    </main>
  );
}
