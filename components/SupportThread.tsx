"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { useI18n } from "@/lib/i18n";
import { timeAgo, useNow } from "@/lib/useNow";
import { buttonPrimary } from "@/lib/ui";

export type SupportMessage = { _id: string; fromAdmin: boolean; body: string; createdAt: number };

// The conversation: bubbles with "mine" on the right, and the composer. The
// writer's page and the admins' thread page share it; `viewer` says whose
// side is the right one.
export default function SupportThread({
  messages,
  viewer,
  onSend,
  empty,
  placeholder,
  notice,
}: {
  messages: SupportMessage[];
  viewer: "writer" | "admin";
  onSend: (body: string) => Promise<unknown>;
  empty?: ReactNode;
  placeholder: string;
  notice?: ReactNode;
}) {
  const { t, locale } = useI18n();
  const now = useNow();
  const showToast = useToast();
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  async function submit() {
    const text = body.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await onSend(text);
      setBody("");
    } catch (err) {
      showToast(toastErrorMessage(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {messages.length === 0 ? (
        empty
      ) : (
        <ul className="flex flex-col gap-3" aria-label={t("Mesajlar")}>
          {messages.map((message) => {
            const mine = message.fromAdmin === (viewer === "admin");
            return (
              <li key={message._id} className={`flex flex-col ${mine ? "items-end" : "items-start"}`}>
                {message.fromAdmin && viewer === "writer" && (
                  <span className="mb-1 text-xs font-semibold text-caramel">{t("Booktions ekibi")}</span>
                )}
                <div
                  className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    mine ? "rounded-br-md bg-accent text-accent-contrast" : "rounded-bl-md border border-border bg-surface"
                  }`}
                >
                  {message.body}
                </div>
                <span className="mt-1 text-xs text-muted">{timeAgo(message.createdAt, now, locale)}</span>
              </li>
            );
          })}
        </ul>
      )}
      <div ref={endRef} />

      {notice}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
        className="rounded-2xl border border-border bg-surface p-3"
      >
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void submit();
            }
          }}
          rows={3}
          maxLength={4000}
          placeholder={placeholder}
          aria-label={placeholder}
          className="w-full resize-y bg-transparent text-sm leading-relaxed outline-none placeholder:text-muted/60"
        />
        <div className="mt-2 flex items-center justify-between gap-3">
          <p className="min-w-0 flex-1 truncate text-xs text-muted">{t("Enter ile gönder, Shift+Enter ile yeni satır")}</p>
          <button type="submit" disabled={sending || !body.trim()} className={buttonPrimary}>
            {t("Gönder")}
          </button>
        </div>
      </form>
    </div>
  );
}
