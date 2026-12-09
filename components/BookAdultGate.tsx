"use client";

import type { ReactNode } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import AdultGate from "@/components/AdultGate";
import PageLoading from "@/components/PageLoading";

// One gate for every page under /book/<id>: the writing's own page, its
// chapters, board, fan fiction, world entries, print view… Nothing of the
// writing renders until the writing itself is known: while it loads (or
// while the reader's identity decides whether they are its writer) the page
// shows a loading state, never the content. The writing's owner and
// co-writers always see it.
export default function BookAdultGate({ bookId, children }: { bookId: Id<"books">; children: ReactNode }) {
  const book = useQuery(api.books.get, { bookId });
  const me = useQuery(api.users.me);
  const role = useQuery(api.members.myRole, { bookId });

  if (book === undefined) return <PageLoading width="wide" variant="book" />;
  // Not visible to this reader: the pages themselves say so; there is no text to hold back.
  if (book === null) return <>{children}</>;
  const adult = book.adult === true || book.smut === true;
  if (adult && (me === undefined || role === undefined)) return <PageLoading width="wide" variant="book" />;
  const writer = role === "owner" || role === "coauthor" || (me !== null && me?._id === book.ownerId);
  return (
    <AdultGate adult={adult} exempt={writer}>
      {children}
    </AdultGate>
  );
}
