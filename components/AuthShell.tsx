import Link from "next/link";
import type { ReactNode } from "react";
import Wordmark from "@/components/Wordmark";
import { card } from "@/lib/ui";

// The small centred page the password-recovery screens share: the wordmark
// (a link home), a heading, and one card.
export default function AuthShell({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-[26rem] flex-col px-4 py-10 sm:py-14">
      <Link href="/" className="self-start text-2xl text-foreground">
        <Wordmark />
      </Link>
      <h1 className="mt-8 font-display text-3xl leading-tight sm:text-4xl">{title}</h1>
      {intro && <p className="mt-3 text-sm leading-relaxed text-muted">{intro}</p>}
      <div className={`${card} mt-6`}>{children}</div>
    </main>
  );
}
