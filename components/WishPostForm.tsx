"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { buttonPrimary, buttonQuiet, card, pillActive, pillInactive, rowWrap } from "@/lib/ui";
import { toastErrorMessage, useToast } from "@/components/Toaster";
import { WISH_CATEGORIES, type WishCategory } from "@/components/WishBits";
import { useT } from "@/lib/i18n";

const TITLE_MAX = 120;
const BODY_MAX = 4000;

// A new request: a short title, the story behind it and a category.
export default function WishPostForm({ onCreated, onCancel }: { onCreated: (postId: Id<"wishPosts">) => void; onCancel: () => void }) {
  const t = useT();
  const create = useMutation(api.wishlist.create);
  const showToast = useToast();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [category, setCategory] = useState<WishCategory>("feature");
  const [pending, setPending] = useState(false);
  const ready = title.trim().length >= 4 && body.trim().length >= 10;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || pending) return;
    setPending(true);
    try {
      const postId = await create({ title, body, category });
      showToast(t("İstek paylaşıldı."), "success");
      onCreated(postId);
    } catch (err) {
      showToast(toastErrorMessage(err));
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className={card}>
      <input
        autoFocus
        value={title}
        maxLength={TITLE_MAX}
        onChange={(event) => setTitle(event.target.value)}
        placeholder={t("İsteğin başlığı")}
        className="w-full bg-transparent font-display text-2xl outline-none placeholder:text-muted/50"
      />
      <textarea
        value={body}
        maxLength={BODY_MAX}
        onChange={(event) => setBody(event.target.value)}
        placeholder={t("Ne istiyorsun? Neden işine yarar, nasıl çalışmasını beklersin?")}
        rows={5}
        className="mt-3 w-full resize-y bg-transparent text-sm leading-relaxed outline-none placeholder:text-muted/50"
      />
      <div className={`${rowWrap} mt-4`} role="radiogroup" aria-label={t("Kategori")}>
        {WISH_CATEGORIES.map((entry) => (
          <button
            key={entry.id}
            type="button"
            role="radio"
            aria-checked={category === entry.id}
            onClick={() => setCategory(entry.id)}
            className={category === entry.id ? pillActive : pillInactive}
          >
            {t(entry.label)}
          </button>
        ))}
      </div>
      <div className="mt-5 flex items-center gap-2.5">
        <button type="submit" disabled={!ready || pending} className={buttonPrimary}>
          {pending ? t("Paylaşılıyor…") : t("İsteği paylaş")}
        </button>
        <button type="button" onClick={onCancel} disabled={pending} className={buttonQuiet}>
          {t("Vazgeç")}
        </button>
        <span className="ml-auto shrink-0 whitespace-nowrap text-xs tabular-nums text-muted">{body.length}/{BODY_MAX}</span>
      </div>
    </form>
  );
}
