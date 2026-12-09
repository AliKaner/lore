"use client";

import { useEffect } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import EmptyState from "@/components/EmptyState";
import SignInPrompt from "@/components/SignInPrompt";
import SupportThread from "@/components/SupportThread";
import { Busy, ListSkeleton } from "@/components/Skeleton";
import { useI18n } from "@/lib/i18n";
import { pageNarrow, pageY } from "@/lib/ui";

export default function SupportPage() {
  const { t } = useI18n();
  const me = useQuery(api.users.me);
  const conversation = useQuery(api.support.mine, me ? {} : "skip");
  const send = useMutation(api.support.send);
  const markRead = useMutation(api.support.markRead);
  const unread = conversation?.thread?.unreadForUser ?? 0;

  // Opening the page, or an answer arriving while it is open, reads it.
  useEffect(() => {
    if (unread > 0) void markRead();
  }, [unread, markRead]);

  if (me === null) return <SignInPrompt title={t("Ekibe yazmak için giriş yap")} />;

  return (
    <main className={`${pageNarrow} ${pageY}`}>
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-caramel">{t("Destek")}</p>
      <h1 className="mt-2 font-display text-5xl tracking-tight">{t("Booktions ekibine yaz")}</h1>
      <p className="mt-3 text-muted">{t("Bir sorun mu yaşıyorsun, bir fikrin mi var? Mesajını doğrudan ekip okur ve burada yanıtlar.")}</p>

      <div className="mt-10">
        {conversation === undefined || conversation === null ? (
          <Busy label={t("Yükleniyor…")}>
            <ListSkeleton rows={3} />
          </Busy>
        ) : (
          <SupportThread
            messages={conversation.messages}
            viewer="writer"
            onSend={(body) => send({ body })}
            placeholder={t("Mesajını yaz…")}
            empty={
              <EmptyState compact title={t("Henüz bir mesajın yok")}>
                <p>{t("Her mesajı ekibimiz okuyor. Yazdıktan sonra yanıt gelince burada ve üst menüde bir işaret göreceksin.")}</p>
              </EmptyState>
            }
            notice={
              conversation.thread?.status === "closed" ? (
                <p className="text-center text-xs text-muted">{t("Bu konuşma kapatıldı. Yeni bir mesaj yazarsan yeniden açılır.")}</p>
              ) : undefined
            }
          />
        )}
      </div>
    </main>
  );
}
