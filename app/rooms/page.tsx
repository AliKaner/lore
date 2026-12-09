"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Lock, Shuffle, Users } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import Loading from "@/components/Loading";
import SignInPrompt from "@/components/SignInPrompt";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { buttonPrimary, buttonSecondary, buttonSmall, inputBase, pageStandard, pageY } from "@/lib/ui";

const DESK_SIZE = 120;
const SEAT_SIZE = 34;
const SEAT_PALETTE = ["bg-accent text-accent-contrast", "bg-caramel-strong text-on-caramel", "bg-ink text-on-ink"];
const IDLE_MS = 45_000;
// The page always shows at least this many desks, empty ones included, so
// it never reads as a bare, abandoned room — an empty one only becomes a
// real room once someone actually sits at it.
const MIN_DESKS = 20;

type Member = { isMe: boolean; username: string | null; words: number; startWords: number; lastSeenAt: number };
type Slot = { roomId: Id<"writingRooms"> | null; hasPassword: boolean; members: Member[] };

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
  onOpen,
  busy,
}: {
  room: Slot;
  now: number;
  onJoin: (roomId: Id<"writingRooms">, password: string) => void;
  onOpen: () => void;
  busy: boolean;
}) {
  const { t, num } = useI18n();
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const empty = room.roomId === null;
  const alreadyIn = room.members.some((m) => m.isMe);
  const full = room.members.length >= 5;
  const totalWords = room.members.reduce((sum, m) => sum + Math.max(0, m.words - m.startWords), 0);

  function handleClick() {
    if (empty) {
      onOpen();
      return;
    }
    if (room.hasPassword && !showPassword) {
      setShowPassword(true);
      return;
    }
    onJoin(room.roomId!, password.trim());
  }

  return (
    <li className={`flex flex-col items-center gap-3 rounded-2xl border p-5 text-center lift ${
      empty
        ? "border-dashed border-border-hover"
        : "border-border bg-surface shadow-[0_20px_40px_-28px_rgba(15,25,57,0.4)]"
    }`}>
      <Desk members={room.members} now={now} />
      {empty ? (
        <p className="text-sm text-muted">{t("Boş masa")}</p>
      ) : (
        <>
          <p className="flex items-center gap-1.5 text-sm font-medium">
            <Users aria-hidden="true" className="h-3.5 w-3.5 text-muted" />
            {t("{n}/5 kişi", { n: room.members.length })}
            {room.hasPassword && <Lock aria-hidden="true" className="h-3.5 w-3.5 text-muted" />}
          </p>
          <p className="text-xs tabular-nums text-muted">{t("Şu ana dek {n} kelime", { n: num(totalWords) })}</p>
        </>
      )}
      {showPassword && !empty && !alreadyIn && (
        <input
          autoFocus
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder={t("Şifre")}
          aria-label={t("Şifre")}
          maxLength={40}
          className={`${inputBase} !h-10 !py-0 bg-background text-center`}
        />
      )}
      <button
        type="button"
        disabled={busy || (!empty && full && !alreadyIn)}
        onClick={handleClick}
        className={`w-full ${
          empty
            ? "inline-flex h-10 items-center justify-center rounded-lg border border-dashed border-border-hover text-sm font-medium text-muted transition-[background-color,border-color,color,transform] duration-150 hover:border-accent hover:text-accent active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50"
            : buttonPrimary
        }`}
      >
        {empty ? t("Masayı aç") : alreadyIn ? t("Masandasın") : full ? t("Masa dolu") : t("Katıl")}
      </button>
    </li>
  );
}

export default function PublicRoomsPage() {
  const me = useQuery(api.users.me);
  const rooms = useQuery(api.rooms.publicRooms, {});
  const joinPublic = useMutation(api.rooms.joinPublic);
  const create = useMutation(api.rooms.create);
  const joinRandom = useMutation(api.rooms.joinRandomPublic);
  const showToast = useToast();
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [now] = useState(() => Date.now());

  async function handleJoin(roomId: Id<"writingRooms">, password: string) {
    setBusy(true);
    try {
      const joined = await joinPublic({ roomId, words: 0, password: password || undefined });
      if (joined.error) showToast(joined.error);
      else showToast(t("Masaya oturdun."), "success");
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleOpen() {
    setBusy(true);
    try {
      await create({ words: 0, visibility: "public" });
      showToast(t("Masa açıldı, oturdun."), "success");
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleRandom() {
    setBusy(true);
    try {
      await joinRandom({ words: 0 });
      showToast(t("Masaya oturdun."), "success");
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const slots: Slot[] = rooms ? [...rooms] : [];
  while (rooms !== undefined && slots.length < MIN_DESKS) slots.push({ roomId: null, hasPassword: false, members: [] });

  return (
    <main className={`${pageStandard} ${pageY}`}>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-x-4 gap-y-4">
        <div>
          <h1 className="mb-1 font-display text-2xl">{t("Herkese açık odalar")}</h1>
          <p className="text-sm text-muted">
            {t("Şu an açık masalardan birine otur; kimse ne yazdığını görmez, yalnızca ilerlemeni.")}
          </p>
        </div>
        {me && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRandom()}
            className={`${buttonSecondary} ${buttonSmall}`}
          >
            <Shuffle aria-hidden="true" className="h-3.5 w-3.5" />
            {t("Rastgele bir masaya otur")}
          </button>
        )}
      </div>

      {me === null ? (
        <SignInPrompt title={t("Odalara katılmak için giriş yap")} />
      ) : rooms === undefined ? (
        <Loading label={t("Odalar yükleniyor…")} />
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3" data-stagger>
          {slots.map((room, i) => (
            <RoomCard
              key={room.roomId ?? `empty-${i}`}
              room={room}
              now={now}
              onJoin={handleJoin}
              onOpen={() => void handleOpen()}
              busy={busy}
            />
          ))}
        </ul>
      )}
    </main>
  );
}
