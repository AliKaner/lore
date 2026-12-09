"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { GripHorizontal, Globe2, Lock, LogOut, Minus, RotateCcw, Users } from "lucide-react";
import { api } from "@/convex/_generated/api";
import RoomAvatar from "@/components/RoomAvatar";
import RoomChat, { ChatUnread } from "@/components/RoomChat";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { usePopupPosition } from "@/lib/popupPosition";
import { roomColor } from "@/lib/roomColors";
import { useDraggable } from "@/lib/useDraggable";
import { buttonPrimary, buttonSecondary, buttonSmall, iconButton, inputBase } from "@/lib/ui";

// A shared, silent writing session: up to 5 people join one room with a
// code, each writing their own thing. Nobody reads anybody else's words —
// just a bar and a word count for how much they've written since joining.

const IDLE_MS = 45_000;
const HEARTBEAT_MS = 12_000;

function roomLink(code: string) {
  if (typeof window === "undefined") return code;
  const url = new URL(window.location.href);
  url.searchParams.set("oda", code);
  return url.toString();
}

function codeFromUrl() {
  if (typeof window === "undefined") return "";
  return new URLSearchParams(window.location.search).get("oda")?.toLocaleUpperCase("en-US") ?? "";
}

// Re-renders every few seconds so "idle" can be judged against the clock
// without reading it inside a query.
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

// Reports live progress while actually writing a chapter: mount this
// (invisible) wherever a live word count is available. The room button
// below is pure display/management and never heartbeats itself, so it can
// be shown in several places (the header, a chapter's toolbar) without
// racing to report different word counts.
export function RoomHeartbeat({ words }: { words: number }) {
  const room = useQuery(api.rooms.mine, {});
  const heartbeat = useMutation(api.rooms.heartbeat);
  const wordsRef = useRef(words);

  useEffect(() => {
    wordsRef.current = words;
  }, [words]);

  useEffect(() => {
    if (!room) return;
    const timer = window.setInterval(() => void heartbeat({ words: wordsRef.current }), HEARTBEAT_MS);
    return () => window.clearInterval(timer);
  }, [room, heartbeat]);

  return null;
}

// The room button: create, join or leave, shown in the header so it's
// reachable from anywhere. `words` only seeds a freshly created or joined
// room's starting count — pass the live count when one is at hand (e.g.
// while already writing a chapter), otherwise it defaults to 0.
export default function WritingRoom({ words = 0 }: { words?: number }) {
  const { t } = useI18n();
  const showToast = useToast();
  const room = useQuery(api.rooms.mine, {});
  const create = useMutation(api.rooms.create);
  const join = useMutation(api.rooms.join);
  const leave = useMutation(api.rooms.leave);

  const [open, setOpen] = useState(false);
  const [joinCode, setJoinCode] = useState(codeFromUrl);
  const [joinPassword, setJoinPassword] = useState("");
  const [isPublic, setIsPublic] = useState(false);
  const [createPassword, setCreatePassword] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const popupPosition = usePopupPosition(box, open, 288);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function handleCreate() {
    setBusy(true);
    try {
      await create({
        words,
        visibility: isPublic ? "public" : "private",
        password: createPassword.trim() || undefined,
      });
      setCreatePassword("");
      setIsPublic(false);
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleJoin() {
    if (!joinCode.trim()) return;
    setBusy(true);
    try {
      const joined = await join({ code: joinCode.trim(), words, password: joinPassword.trim() || undefined });
      if (joined.error) showToast(joined.error);
      else setJoinPassword("");
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleLeave() {
    setBusy(true);
    try {
      await leave({});
      setOpen(false);
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(roomLink(room.code));
      showToast(t("Bağlantı kopyalandı."), "success");
    } catch {}
  }

  return (
    <>
      <div ref={box} className="relative">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={t("Birlikte yaz")}
          title={t("Birlikte yaz")}
          className={`${iconButton} relative ${open ? "!bg-accent-soft/70 !text-foreground" : ""}`}
        >
          <Users aria-hidden="true" className="h-[1.125rem] w-[1.125rem]" />
          {room && (
            <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-caramel px-1 text-center text-[9px] font-semibold leading-4 tabular-nums text-ink">
              {room.members.length}
            </span>
          )}
        </button>

        {open && (
          <div
            className="menu-pop fixed z-[60] max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-2xl border border-border bg-surface p-4 shadow-[0_24px_50px_-24px_rgba(15,25,57,0.45)]"
            style={{ ...popupPosition, transformOrigin: "100% 0" }}
          >
            {room ? (
              <>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Birlikte yazıyorsun")}</p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft/60 px-2 py-0.5 text-[10px] font-medium text-foreground">
                    {room.visibility === "public" ? (
                      <Globe2 aria-hidden="true" className="h-3 w-3" />
                    ) : (
                      <Lock aria-hidden="true" className="h-3 w-3" />
                    )}
                    {room.visibility === "public" ? t("Herkese açık") : t("Özel")}
                  </span>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {t("Kimse ne yazdığını görmez; yalnızca ne kadar yazdığın görünür.")}
                </p>
                <div className="mt-4 flex items-center gap-2.5">
                  <span className="flex-1 rounded-lg border border-dashed border-border-hover bg-background px-2.5 py-1.5 text-center font-display text-lg tracking-[0.2em]">
                    {room.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyLink()}
                    className={`${buttonSecondary} ${buttonSmall}`}
                  >
                    {t("Kopyala")}
                  </button>
                </div>
                <div className="mt-3 border-t border-border pt-2">
                  <RoomChat code={room.code} />
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLeave()}
                  className="mt-4 inline-flex items-center gap-1.5 text-sm text-muted underline decoration-dotted underline-offset-4 hover:text-foreground disabled:opacity-50"
                >
                  <LogOut aria-hidden="true" className="h-3.5 w-3.5" />
                  {t("Odadan çık")}
                </button>
              </>
            ) : (
              <>
                <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Birlikte yaz")}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {t("En fazla 5 kişi aynı anda yazar; kimse kimsenin yazdığını görmez, yalnızca ilerlemesini.")}
                </p>
                <label className="mt-4 flex items-center gap-2 text-xs text-muted">
                  <input
                    type="checkbox"
                    checked={isPublic}
                    onChange={(event) => setIsPublic(event.target.checked)}
                    className="size-3.5 rounded border-border accent-accent"
                  />
                  {t("Herkese açık yap (odalar sayfasında görünsün)")}
                </label>
                <input
                  value={createPassword}
                  onChange={(event) => setCreatePassword(event.target.value)}
                  placeholder={t("Şifre (opsiyonel)")}
                  aria-label={t("Şifre (opsiyonel)")}
                  maxLength={40}
                  className={`${inputBase} mt-3 !bg-background`}
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreate()}
                  className={`${buttonPrimary} mt-3 w-full`}
                >
                  {t("Oda aç")}
                </button>
                <div className="mt-4 flex items-center gap-2.5">
                  <input
                    value={joinCode}
                    onChange={(event) => setJoinCode(event.target.value)}
                    placeholder={t("Oda kodu")}
                    aria-label={t("Oda kodu")}
                    maxLength={6}
                    className={`${inputBase} min-w-0 flex-1 !bg-background uppercase tracking-[0.15em]`}
                  />
                  <button
                    type="button"
                    disabled={busy || !joinCode.trim()}
                    onClick={() => void handleJoin()}
                    className={buttonSecondary}
                  >
                    {t("Katıl")}
                  </button>
                </div>
                <input
                  value={joinPassword}
                  onChange={(event) => setJoinPassword(event.target.value)}
                  placeholder={t("Şifre (gerekirse)")}
                  aria-label={t("Şifre (gerekirse)")}
                  maxLength={40}
                  className={`${inputBase} mt-3 !bg-background`}
                />
                <Link
                  href="/rooms"
                  onClick={() => setOpen(false)}
                  className="mt-4 block text-center text-xs text-muted underline decoration-dotted underline-offset-4 hover:text-foreground"
                >
                  {t("Herkese açık odalara göz at →")}
                </Link>
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}

// Whether the writer tucked the panel away, remembered on this device.
function useHiddenPanel() {
  const [hidden, setHidden] = useState(() => {
    try {
      return window.localStorage.getItem("booktion:oda-paneli") === "1";
    } catch {
      return false;
    }
  });
  return [
    hidden,
    (next: boolean) => {
      setHidden(next);
      try {
        window.localStorage.setItem("booktion:oda-paneli", next ? "1" : "0");
      } catch {}
    },
  ] as const;
}

// The floating progress panel: mounted outside the header on purpose (a
// `fixed` box inside the header would be pinned to it instead of the
// viewport, since the header's backdrop-blur gives it its own containing
// block). Shares the same `rooms.mine` subscription as the toolbar button
// above, so this costs no extra query.
export function WritingRoomPanel() {
  const { t, num } = useI18n();
  const room = useQuery(api.rooms.mine, {});
  const now = useNow(!!room);
  const [hidden, setHidden] = useHiddenPanel();
  const grip = useDraggable("booktion:oda-paneli-konum");
  const { anchor } = grip;
  if (!room) return null;

  const maxDelta = Math.max(1, ...room.members.map((m) => Math.max(0, m.words - m.startWords)));
  const order = room.members.map((m) => m.userId);

  if (hidden) {
    return (
      <button
        ref={anchor}
        type="button"
        onClick={() => {
          if (!grip.consumeDragClick()) setHidden(false);
        }}
        {...grip.pointerProps}
        {...grip.keyProps}
        aria-label={t("Birlikte yazanlar")}
        title={`${t("Birlikte yazanlar")} · ${t("Taşı")}`}
        style={grip.style}
        className={`menu-pop fixed z-30 inline-flex h-10 touch-none select-none items-center gap-1.5 rounded-full border border-border bg-surface/95 px-3 text-sm shadow-[0_12px_28px_-16px_rgba(15,25,57,0.45)] backdrop-blur motion-reduce:transition-none ${grip.dragging ? "cursor-grabbing" : "cursor-grab transition-colors hover:bg-accent-soft/60"}`}
      >
        <Users aria-hidden="true" className="h-4 w-4" />
        <span className="tabular-nums text-xs font-semibold">{room.members.length}</span>
        <ChatUnread code={room.code} />
      </button>
    );
  }

  return (
    <div
      ref={anchor}
      style={grip.style}
      className="menu-pop fixed z-30 w-60 rounded-2xl border border-border bg-surface/95 p-3.5 shadow-[0_20px_40px_-20px_rgba(15,25,57,0.45)] backdrop-blur"
    >
      <div
        {...grip.pointerProps}
        className={`mb-2 flex touch-none select-none items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted ${grip.dragging ? "cursor-grabbing" : "cursor-grab"}`}
      >
        <button
          type="button"
          {...grip.keyProps}
          aria-label={t("Taşı")}
          title={t("Taşı")}
          className="-my-1 -ml-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground motion-reduce:transition-none"
        >
          <GripHorizontal aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
        <span className="min-w-0 flex-1 truncate">{t("Birlikte yazanlar")}</span>
        {grip.moved && (
          <button
            type="button"
            onClick={grip.reset}
            onPointerDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
            aria-label={t("Konumu sıfırla")}
            title={t("Konumu sıfırla")}
            className="-my-1 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground motion-reduce:transition-none"
          >
            <RotateCcw aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setHidden(true)}
          onPointerDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
          aria-label={t("Gizle")}
          title={t("Gizle")}
          className="-my-1 -mr-1.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground motion-reduce:transition-none"
        >
          <Minus aria-hidden="true" className="h-3.5 w-3.5" />
        </button>
      </div>
      <ul className="flex flex-col gap-2">
        {room.members.map((member) => {
          const delta = Math.max(0, member.words - member.startWords);
          const idle = now - member.lastSeenAt > IDLE_MS;
          const color = roomColor(member.userId, order);
          return (
            <li key={member.userId} className="text-sm">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className={`flex min-w-0 items-center gap-1.5 ${idle ? "text-muted" : ""}`}>
                  <RoomAvatar id={member.userId} photo={member.avatarStorageId} color={color} />
                  <span className="min-w-0 truncate font-medium" style={idle ? undefined : { color }}>
                    {member.isMe ? t("Sen") : `@${member.username ?? "—"}`}
                  </span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted">{num(delta)}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-accent-soft/50">
                <div
                  className={`h-full rounded-full transition-[width] duration-700 motion-reduce:transition-none ${idle ? "bg-border-hover" : ""}`}
                  style={{ width: `${Math.min(100, (delta / maxDelta) * 100)}%`, ...(idle ? {} : { backgroundColor: color }) }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 border-t border-border pt-2">
        <RoomChat code={room.code} />
      </div>
    </div>
  );
}
