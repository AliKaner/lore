"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { EyeOff } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { ENTITY_KIND_ORDER } from "@/convex/entityKinds";
import RelationsGraph from "@/components/entity/RelationsGraph";
import { KindGlyph } from "@/components/entity/shared";
import { useEntityKinds } from "@/lib/localized";
import { useI18n } from "@/lib/i18n";
import { buttonPrimary, buttonSmall } from "@/lib/ui";

// The universe a book happens in, on its page: the worlds it belongs to
// (nested ones shown as a path), its characters and places, the events of
// those worlds and how the characters are tied. For a reader all of it sits
// behind a spoiler warning, blurred until they choose to look; the writer
// sees it plainly.
export default function BookUniverse({ bookId, isOwner }: { bookId: Id<"books">; isOwner: boolean }) {
  const { t, num } = useI18n();
  const kinds = useEntityKinds();
  const universe = useQuery(api.worlds.universeOfBook, { bookId });
  const myWorlds = useQuery(api.worlds.listForBook, isOwner ? { bookId } : "skip");
  const ensure = useMutation(api.worlds.ensureForBook);
  const ensured = useRef(false);
  const [revealed, setRevealed] = useState(false);

  // A book made before worlds existed gets its own the first time its
  // writer opens it.
  useEffect(() => {
    if (!isOwner || myWorlds === undefined || myWorlds.length > 0 || ensured.current) return;
    ensured.current = true;
    void ensure({ bookId }).catch(() => {
      ensured.current = false;
    });
  }, [isOwner, myWorlds, ensure, bookId]);

  if (universe === undefined) return null;
  const { worlds, entities, events } = universe;
  const hasContent = entities.length > 0 || events.length > 0;
  if (!hasContent && !(isOwner && worlds.length > 0)) return null;

  const hidden = !isOwner && !revealed;

  return (
    <section aria-label={t("Evreni")}>
      <h2 className="mb-4 font-display text-2xl">{t("Evreni")}</h2>
      {worlds.length > 0 && (
        <ul className="mb-5 flex flex-wrap gap-2">
          {worlds.map((world) => (
            <li key={world._id} className="rounded-full bg-accent-soft/60 px-3 py-1 text-xs text-foreground">
              {[...world.path, world.title].join(" › ")}
            </li>
          ))}
        </ul>
      )}
      {!hasContent ? (
        <p className="text-sm text-muted">{t("Bu kitabın evreninde henüz karakter ya da olay yok.")}</p>
      ) : (
        <div className={`relative ${hidden ? "min-h-48" : ""}`}>
          <div
            aria-hidden={hidden}
            inert={hidden}
            className={`flex flex-col gap-8 transition-[filter] duration-300 ${hidden ? "select-none blur-md" : ""}`}
          >
            {entities.length > 0 && (
              <div className="flex flex-col gap-5">
                {ENTITY_KIND_ORDER.filter((kind) => entities.some((entity) => entity.kind === kind)).map((kind) => (
                  <div key={kind}>
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{kinds[kind].plural}</p>
                    <ul data-stagger className="flex flex-wrap gap-2">
                      {entities
                        .filter((entity) => entity.kind === kind)
                        .map((entity) => (
                          <li key={entity._id}>
                            <Link
                              href={isOwner ? `/world/${entity._id}` : `/book/${bookId}/world/${entity._id}`}
                              title={entity.summary ?? undefined}
                              className="flex items-center gap-2 rounded-full border border-border py-1 pl-1 pr-3 transition-[color,border-color,transform] duration-150 hover:border-border-hover hover:text-accent active:scale-[0.97]"
                            >
                              {entity.coverUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={entity.coverUrl} alt="" className="h-8 w-8 rounded-full object-cover" loading="lazy" decoding="async" />
                              ) : (
                                <span className="inline-flex h-8 w-8 items-center justify-center">
                                  <KindGlyph kind={entity.kind} />
                                </span>
                              )}
                              <span className="text-sm">{entity.name}</span>
                            </Link>
                          </li>
                        ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            <RelationsGraph bookId={bookId} height={300} title={t("Karakter ilişkileri")} />

            {events.length > 0 && (
              <div>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">{t("Zaman çizelgesi")}</p>
                <ol className="relative flex flex-col gap-3 border-l border-border pl-4">
                  {events.map((event) => (
                    <li key={event._id} className="relative text-sm leading-snug">
                      <span aria-hidden="true" className="absolute -left-[1.3rem] top-1.5 h-2 w-2 rounded-full bg-caramel" />
                      <span className="mr-2 font-display tabular-nums text-muted">
                        {event.dateLabel ?? (event.year === null ? "—" : num(event.year))}
                      </span>
                      {event.title}
                      {event.worldTitle && <span className="ml-2 text-xs text-muted">· {event.worldTitle}</span>}
                      {event.description && <p className="mt-0.5 text-xs leading-relaxed text-muted">{event.description}</p>}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>

          {hidden && (
            <div className="absolute inset-0 flex items-center justify-center p-4">
              <div role="alert" className="max-w-xs rounded-2xl border border-caramel/60 bg-surface/95 px-5 py-4 text-center shadow-lg">
                <EyeOff aria-hidden="true" className="mx-auto h-5 w-5 text-caramel" />
                <p className="mt-2 text-sm font-semibold">{t("Spoiler uyarısı")}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  {t("Karakterler, olaylar ve ilişkiler hikâyeden ipuçları verebilir.")}
                </p>
                <button
                  type="button"
                  onClick={() => setRevealed(true)}
                  className={`${buttonPrimary} ${buttonSmall} mt-4`}
                >
                  {t("Yine de göster")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
