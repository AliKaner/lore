"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import { MessageCircle, Send, Smile } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { ROOM_EMOJI, ROOM_MESSAGE_MAX, messageLength } from "@/convex/roomChat";
import RoomAvatar from "@/components/RoomAvatar";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { PICKER_EMOJI, chatSeenKey, insertAtCursor, showCounter, unreadCount } from "@/lib/chat";
import { useI18n } from "@/lib/i18n";
import { roomColor } from "@/lib/roomColors";
import { timeAgo, useNow } from "@/lib/useNow";
import { iconButton, inputBase } from "@/lib/ui";

// A writing room's chat: short texts and one-tap emoji between its members.
// Everything is drawn as plain text — no HTML, no links.

const SEEN_EVENT = "booktion:oda-sohbet-okundu";

// When the writer last looked at this room's chat, kept on this device and
// shared by every place the chat is drawn.
function useChatSeen(code: string) {
  const key = chatSeenKey(code);
  const seen = useSyncExternalStore(
    (onChange) => {
      window.addEventListener("storage", onChange);
      window.addEventListener(SEEN_EVENT, onChange);
      return () => {
        window.removeEventListener("storage", onChange);
        window.removeEventListener(SEEN_EVENT, onChange);
      };
    },
    () => {
      try {
        return Number(window.localStorage.getItem(key)) || 0;
      } catch {
        return 0;
      }
    },
    () => 0,
  );
  const markSeen = useCallback(
    (at: number) => {
      try {
        if (at <= (Number(window.localStorage.getItem(key)) || 0)) return;
        window.localStorage.setItem(key, String(at));
        window.dispatchEvent(new Event(SEEN_EVENT));
      } catch {}
    },
    [key],
  );
  return [seen, markSeen] as const;
}

function UnreadCount({ n }: { n: number }) {
  const { t, num } = useI18n();
  if (n === 0) return null;
  return (
    <span
      role="img"
      aria-label={t("{n} okunmamış mesaj", { n })}
      className="min-w-4 rounded-full bg-caramel px-1 text-center text-[9px] font-semibold leading-4 tabular-nums text-ink"
    >
      {n > 9 ? "9+" : num(n)}
    </span>
  );
}

// How many messages from the others the writer hasn't looked at yet, for
// places that show the room without its chat.
export function ChatUnread({ code }: { code: string }) {
  const messages = useQuery(api.rooms.messages, {});
  const [seen] = useChatSeen(code);
  return <UnreadCount n={unreadCount(messages ?? [], seen)} />;
}

export default function RoomChat({ code }: { code: string }) {
  const { t, locale } = useI18n();
  const showToast = useToast();
  const messages = useQuery(api.rooms.messages, {});
  const order = (useQuery(api.rooms.mine, {})?.members ?? []).map((m) => m.userId);
  const sendMessage = useMutation(api.rooms.sendMessage);
  const now = useNow();
  const [seen, markSeen] = useChatSeen(code);
  const [open, setOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [draft, setDraft] = useState("");
  const list = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const stuck = useRef(true);
  const panelId = `room-chat-${code}`;

  const newest = messages?.length ? messages[messages.length - 1].createdAt : 0;
  useEffect(() => {
    if (open && newest) markSeen(newest);
  }, [open, newest, markSeen]);

  useEffect(() => {
    const el = list.current;
    if (!open || !el) return;
    const toEnd = () => {
      if (stuck.current) el.scrollTop = el.scrollHeight;
    };
    toEnd();
    // Big emoji settle into their final height a moment later (the emoji font
    // loads after the first paint), so the end is found again once they have.
    const frame = requestAnimationFrame(toEnd);
    const later = window.setTimeout(toEnd, 200);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(later);
    };
  }, [open, messages]);

  const unread = unreadCount(messages ?? [], seen);
  const length = messageLength(draft);
  const over = length > ROOM_MESSAGE_MAX;

  // Read aloud for the others' words only, never for the writer's own.
  let announcement = "";
  for (let i = (messages?.length ?? 0) - 1; i >= 0; i--) {
    const message = messages![i];
    if (!message.isMe) {
      announcement = `${message.username ?? ""}: ${message.body}`;
      break;
    }
  }

  async function send(kind: "text" | "emoji", body: string) {
    try {
      await sendMessage({ kind, body });
      return true;
    } catch (err) {
      showToast(toastErrorMessage(err));
      return false;
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || over) return;
    setDraft("");
    setPicking(false);
    stuck.current = true;
    if (!(await send("text", body))) setDraft((current) => current || body);
  }

  function insertEmoji(emoji: string) {
    const field = input.current;
    const start = field?.selectionStart ?? draft.length;
    const end = field?.selectionEnd ?? draft.length;
    const next = insertAtCursor(draft, emoji, start, end);
    setDraft(next.text);
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(next.caret, next.caret);
    });
  }

  // Pressing these must leave the focus (the editor's, usually) where it is.
  const keepFocus = (event: { preventDefault: () => void }) => event.preventDefault();

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-center gap-1.5 rounded-lg py-1 text-left text-sm text-muted transition-colors hover:text-foreground motion-reduce:transition-none"
      >
        <MessageCircle aria-hidden="true" className="h-3.5 w-3.5" />
        <span>{t("Sohbet")}</span>
        <UnreadCount n={unread} />
      </button>

      {open && (
        <div id={panelId} className="mt-1.5">
          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>
          <ul
            ref={list}
            aria-label={t("Sohbet mesajları")}
            onScroll={(event) => {
              const el = event.currentTarget;
              stuck.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
            }}
            className="flex max-h-[min(22rem,45vh)] min-h-12 flex-col gap-1.5 overflow-y-auto rounded-lg bg-background p-2"
          >
            {messages?.length === 0 && <li className="m-auto text-center text-xs text-muted">{t("Henüz mesaj yok; bir merhaba de.")}</li>}
            {messages?.map((message) => {
              const color = roomColor(message.userId, order);
              return (
                <li key={message._id} className={`flex flex-col ${message.isMe ? "items-end" : "items-start"}`}>
                  <span className="flex max-w-full items-center gap-1 text-[10px] text-muted">
                    {!message.isMe && <RoomAvatar id={message.userId} photo={message.avatarStorageId} color={color} className="h-4 w-4" />}
                    {!message.isMe && (
                      <span className="truncate font-medium" style={{ color }}>
                        @{message.username ?? "—"}
                      </span>
                    )}
                    <span className="shrink-0">{timeAgo(message.createdAt, now, locale)}</span>
                  </span>
                  {message.kind === "emoji" ? (
                    <span className="room-emoji py-0.5 text-3xl leading-[1.3]">{message.body}</span>
                  ) : (
                    <span
                      style={message.isMe ? { backgroundColor: color, color: "#fff" } : { backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)`, boxShadow: `inset 3px 0 0 ${color}` }}
                      className="max-w-[90%] whitespace-pre-wrap break-words rounded-2xl px-2.5 py-1 text-sm"
                    >
                      {message.body}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>

          <div role="group" aria-label={t("Hızlı emoji")} className="mt-1.5 flex flex-wrap gap-0.5">
            {ROOM_EMOJI.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onMouseDown={keepFocus}
                onClick={() => void send("emoji", emoji)}
                aria-label={t("{emoji} gönder", { emoji })}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-base transition-[background-color,transform] hover:bg-accent-soft/60 active:scale-90 motion-reduce:transition-none"
              >
                {emoji}
              </button>
            ))}
          </div>

          {picking && (
            <div role="group" aria-label={t("Emoji seç")} className="mt-1.5 grid grid-cols-8 gap-0.5 rounded-lg bg-background p-1">
              {PICKER_EMOJI.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => insertEmoji(emoji)}
                  aria-label={emoji}
                  className="inline-flex h-6 w-full items-center justify-center rounded-md text-sm hover:bg-accent-soft/60"
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}

          <form onSubmit={(event) => void submit(event)} className="mt-1.5 flex items-center gap-1">
            <input
              ref={input}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder={t("Mesaj yaz…")}
              aria-label={t("Mesaj")}
              aria-invalid={over}
              autoComplete="off"
              className={`${inputBase} !min-h-8 min-w-0 flex-1 !px-2.5 !py-1 !text-sm`}
            />
            <button
              type="button"
              onMouseDown={keepFocus}
              onClick={() => setPicking((p) => !p)}
              aria-expanded={picking}
              aria-label={t("Emoji ekle")}
              title={t("Emoji ekle")}
              className={`${iconButton} !h-8 !w-8`}
            >
              <Smile aria-hidden="true" />
            </button>
            <button
              type="submit"
              disabled={!draft.trim() || over}
              aria-label={t("Gönder")}
              title={t("Gönder")}
              className={`${iconButton} !h-8 !w-8 disabled:pointer-events-none disabled:opacity-40`}
            >
              <Send aria-hidden="true" />
            </button>
          </form>
          {showCounter(draft) && (
            <p className={`mt-1 text-right text-[10px] tabular-nums ${over ? "text-red-600 dark:text-red-300" : "text-muted"}`}>
              {length}/{ROOM_MESSAGE_MAX}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
