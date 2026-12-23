"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/lib/i18n";

// The landing page's "invitation code" line: the code goes to the Plus
// page, which signs the visitor in first if need be.
// The shape of a code, shown greyed in the field.
const CODE_HINT = "BOOK-XXXX-XXXX";

export default function LandingCodeForm() {
  const { t } = useI18n();
  const router = useRouter();
  const [code, setCode] = useState("");

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const trimmed = code.trim();
        router.push(trimmed ? `/membership?code=${encodeURIComponent(trimmed)}#kod` : "/membership#kod");
      }}
      className="mx-auto flex w-full max-w-md flex-wrap items-center justify-center gap-2.5"
    >
      <label htmlFor="landing-code" className="w-full text-center text-sm text-muted">
        {t("Davet ya da hediye kodun var mı?")}
      </label>
      <input
        id="landing-code"
        value={code}
        onChange={(event) => setCode(event.target.value)}
        placeholder={CODE_HINT}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={32}
        className="h-10 min-w-0 flex-1 basis-44 rounded-lg border border-border bg-surface px-3.5 font-mono text-sm uppercase tracking-wider outline-none transition-colors hover:border-border-hover focus:border-accent"
      />
      <button
        type="submit"
        className="inline-flex h-10 shrink-0 items-center justify-center whitespace-nowrap rounded-lg border border-foreground/25 px-5 text-sm font-medium transition-colors hover:border-foreground/60 active:scale-[0.97]"
      >
        {t("Kodu kullan")}
      </button>
    </form>
  );
}
