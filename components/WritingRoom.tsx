"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { Globe2, Lock, LogOut, Users } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { usePopupPosition } from "@/lib/popupPosition";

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
      await join({ code: joinCode.trim(), words, password: joinPassword.trim() || undefined });
      setJoinPassword("");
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
          title={t("Birlikte yaz")}
          className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm transition-colors ${
            open ? "bg-accent-soft/70 text-foreground" : "text-muted hover:bg-accent-soft/60 hover:text-foreground"
          }`}
        >
          <Users aria-hidden="true" className="h-4 w-4" />
          <span className="hidden 2xl:inline">{t("Oda")}</span>
          {room && (
            <span className="min-w-5 rounded-full bg-accent-soft px-1.5 text-center text-[11px] font-semibold tabular-nums text-foreground">
              {room.members.length}/5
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
                <div className="mt-3 flex items-center gap-2">
                  <span className="flex-1 rounded-lg border border-dashed border-border-hover bg-background px-2.5 py-1.5 text-center font-display text-lg tracking-[0.2em]">
                    {room.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyLink()}
                    className="rounded-full bg-accent-soft/60 px-3 py-1.5 text-xs font-medium text-foreground hover:bg-accent-soft"
                  >
                    {t("Kopyala")}
                  </button>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleLeave()}
                  className="mt-3 inline-flex items-center gap-1.5 text-sm text-muted underline decoration-dotted underline-offset-4 hover:text-foreground disabled:opacity-50"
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
                <label className="mt-3 flex items-center gap-2 text-xs text-muted">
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
                  className="mt-2 h-9 w-full rounded-full border border-border bg-background px-3 text-sm outline-none focus:border-accent"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCreate()}
                  className="mt-2 w-full rounded-full bg-accent py-2 text-sm font-medium text-accent-contrast hover:bg-accent-hover disabled:opacity-50"
                >
                  {t("Oda aç")}
                </button>
                <div className="mt-3 flex items-center gap-2">
                  <input
                    value={joinCode}
                    onChange={(event) => setJoinCode(event.target.value)}
                    placeholder={t("Oda kodu")}
                    aria-label={t("Oda kodu")}
                    maxLength={6}
                    className="h-9 min-w-0 flex-1 rounded-full border border-border bg-background px-3 text-sm uppercase tracking-[0.15em] outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    disabled={busy || !joinCode.trim()}
                    onClick={() => void handleJoin()}
                    className="h-9 shrink-0 rounded-full border border-border px-3 text-sm hover:border-border-hover disabled:opacity-50"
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
                  className="mt-2 h-9 w-full rounded-full border border-border bg-background px-3 text-sm outline-none focus:border-accent"
                />
                <Link
                  href="/rooms"
                  onClick={() => setOpen(false)}
                  className="mt-3 block text-center text-xs text-muted underline decoration-dotted underline-offset-4 hover:text-foreground"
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

// The floating progress panel: mounted outside the header on purpose (a
// `fixed` box inside the header would be pinned to it instead of the
// viewport, since the header's backdrop-blur gives it its own containing
// block). Shares the same `rooms.mine` subscription as the toolbar button
// above, so this costs no extra query.
export function WritingRoomPanel() {
  const { t, num } = useI18n();
  const room = useQuery(api.rooms.mine, {});
  const now = useNow(!!room);
  if (!room) return null;

  const maxDelta = Math.max(1, ...room.members.map((m) => Math.max(0, m.words - m.startWords)));

  return (
    <div className="fixed bottom-4 right-4 z-30 w-52 rounded-xl border border-border bg-surface/95 p-3 shadow-[0_20px_40px_-20px_rgba(15,25,57,0.45)] backdrop-blur">
      <p className="mb-2 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
        <Users aria-hidden="true" className="h-3 w-3" />
        {t("Birlikte yazanlar")}
      </p>
      <ul className="flex flex-col gap-2">
        {room.members.map((member, i) => {
          const delta = Math.max(0, member.words - member.startWords);
          const idle = now - member.lastSeenAt > IDLE_MS;
          return (
            <li key={i} className="text-sm">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className={`min-w-0 truncate ${idle ? "text-muted" : ""}`}>
                  {member.isMe ? t("Sen") : `@${member.username ?? "—"}`}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted">{num(delta)}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-accent-soft/50">
                <div
                  className={`h-full rounded-full transition-[width] duration-700 ${idle ? "bg-border-hover" : "bg-accent"}`}
                  style={{ width: `${Math.min(100, (delta / maxDelta) * 100)}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
