"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { recordIcon } from "@/components/ProjectIcon";
import { useI18n } from "@/lib/i18n";
import { colorHex } from "@/lib/projectStyle";
import { layoutMap, neighboursOf, type MapEdge } from "@/lib/projectMap";
import type { TreeItem } from "@/lib/projectTree";

const FALLBACK = "#26428b";
const radius = (words: number, scale = 1) => (10 + Math.min(9, Math.sqrt(words) / 5)) * scale;

// The colour a document is drawn in: its own, else the nearest folder above it that has one.
function tintOf(items: Map<string, TreeItem>, id: string): string {
  for (let at: string | null = id; at; at = items.get(at)?.parentId ?? null) {
    const hex = colorHex(items.get(at)?.color);
    if (hex) return hex;
  }
  return FALLBACK;
}

// How the project's documents link to each other: dots for documents, arrows for
// links. Click a dot to open that document; the map stays on this page. The compact
// one fits the folders panel; the large one is drawn beside it, with a close button.
export default function ProjectMap({
  items,
  edges,
  selected,
  onOpen,
  compact = false,
  onClose,
}: {
  items: TreeItem[];
  edges: MapEdge[];
  selected: string | null;
  onOpen: (id: string) => void;
  compact?: boolean;
  onClose?: () => void;
}) {
  const { t, num } = useI18n();
  const byId = useMemo(() => new Map(items.map((item) => [item._id, item])), [items]);
  const docs = useMemo(() => items.filter((item) => item.type === "doc"), [items]);
  const live = useMemo(() => edges.filter((edge) => byId.get(edge.from)?.type === "doc" && byId.get(edge.to)?.type === "doc"), [edges, byId]);
  const linked = useMemo(() => new Set(live.flatMap((edge) => [edge.from, edge.to])), [live]);
  const [onlyLinked, setOnlyLinked] = useState(true);
  const [hover, setHover] = useState<string | null>(null);

  const shown = useMemo(() => (onlyLinked && linked.size > 0 ? docs.filter((doc) => linked.has(doc._id)) : docs), [docs, linked, onlyLinked]);
  const placed = useMemo(() => layoutMap(shown.map((doc) => ({ id: doc._id })), live), [shown, live]);
  const at = useMemo(() => new Map(placed.map((p) => [p.id, p])), [placed]);

  const grow = Math.max(1, Math.sqrt(shown.length / (compact ? 8 : 18)));
  const W = Math.round((compact ? 420 : 900) * grow);
  const H = Math.round(W * (compact ? 0.95 : 0.64));
  const PAD_X = compact ? 56 : 120;
  const PAD_Y = compact ? 44 : 70;
  const dot = compact ? 0.8 : 1;
  const labelAt = compact ? 17 : 22;
  const labelMax = compact ? 14 : 22;
  const sx = (x: number) => PAD_X + x * (W - PAD_X * 2);
  const sy = (y: number) => PAD_Y + y * (H - PAD_Y * 2);
  const focus = hover ?? selected;
  const near = focus ? neighboursOf(focus, live) : null;

  if (docs.length === 0) return <p className="py-6 text-sm text-muted">{t("Henüz belge yok.")}</p>;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div>
          {!compact && <h2 className="font-display text-2xl">{t("Bağlantı haritası")}</h2>}
          <p className={compact ? "text-xs text-muted" : "mt-0.5 text-xs text-muted"}>
            {t("{n} belge", { n: num(shown.length) })} · {t("{n} bağlantı", { n: num(live.length) })}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {linked.size > 0 && linked.size < docs.length && (
            <label className={`flex cursor-pointer items-center gap-2 text-muted ${compact ? "text-xs" : "text-sm"}`}>
              <input type="checkbox" checked={onlyLinked} onChange={(event) => setOnlyLinked(event.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
              {t("Sadece bağlı olanlar")}
            </label>
          )}
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              title={t("Kapat")}
              aria-label={t("Kapat")}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-accent-soft/60 hover:text-foreground"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {live.length === 0 && (
        <p className={`mt-3 rounded-xl border border-dashed border-border text-muted ${compact ? "px-3 py-2 text-xs" : "mt-4 px-4 py-3 text-sm"}`}>
          {t("Henüz bağlantı yok. Bir belgede [[ yaz ya da bağlantı düğmesini kullan; bağlananlar burada çizilir.")}
        </p>
      )}

      <div className={`overflow-auto rounded-2xl border border-border bg-surface ${compact ? "mt-3" : "mt-4"}`}>
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t("Bağlantı haritası")} className={`block h-auto w-full ${compact ? "" : "min-w-[34rem]"}`}>
          <defs>
            <marker id="map-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill="currentColor" />
            </marker>
          </defs>
          <g className="text-muted">
            {live.map((edge) => {
              const a = at.get(edge.from);
              const b = at.get(edge.to);
              if (!a || !b) return null;
              const lit = focus !== null && (edge.from === focus || edge.to === focus);
              // The arrow stops at the edge of the dot it points to.
              const dx = sx(b.x) - sx(a.x);
              const dy = sy(b.y) - sy(a.y);
              const len = Math.hypot(dx, dy) || 1;
              const back = radius(byId.get(edge.to)?.words ?? 0, dot) + 4;
              return (
                <line
                  key={`${edge.from}>${edge.to}`}
                  x1={sx(a.x)}
                  y1={sy(a.y)}
                  x2={sx(b.x) - (dx / len) * back}
                  y2={sy(b.y) - (dy / len) * back}
                  stroke="currentColor"
                  strokeWidth={lit ? 2 : 1.2}
                  opacity={focus === null || lit ? (lit ? 0.9 : 0.45) : 0.12}
                  markerEnd="url(#map-arrow)"
                />
              );
            })}
          </g>
          {shown.map((doc) => {
            const p = at.get(doc._id);
            if (!p) return null;
            const r = radius(doc.words, dot);
            const dim = focus !== null && doc._id !== focus && !near?.has(doc._id);
            const title = doc.title || t("Başlıksız belge");
            const Icon = doc.record ? recordIcon(doc.record) : null;
            return (
              <g
                key={doc._id}
                role="button"
                tabIndex={0}
                aria-label={title}
                onClick={() => onOpen(doc._id)}
                onKeyDown={(event) => (event.key === "Enter" || event.key === " ") && onOpen(doc._id)}
                onMouseEnter={() => setHover(doc._id)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(doc._id)}
                onBlur={() => setHover(null)}
                className="cursor-pointer outline-none"
                opacity={dim ? 0.3 : 1}
              >
                <circle cx={sx(p.x)} cy={sy(p.y)} r={r + 6} fill="transparent" />
                <circle
                  cx={sx(p.x)}
                  cy={sy(p.y)}
                  r={r}
                  fill={tintOf(byId, doc._id)}
                  stroke={doc._id === selected ? "var(--foreground)" : "var(--surface)"}
                  strokeWidth={doc._id === selected ? 3 : 2}
                />
                {Icon && <Icon aria-hidden="true" x={sx(p.x) - r * 0.6} y={sy(p.y) - r * 0.6} width={r * 1.2} height={r * 1.2} stroke="#fff" pointerEvents="none" />}
                <text x={sx(p.x)} y={sy(p.y) + r + labelAt} textAnchor="middle" fontSize={compact ? 17 : 19} fill="var(--foreground)" style={{ paintOrder: "stroke", stroke: "var(--surface)", strokeWidth: 3 }}>
                  {title.length > labelMax ? `${title.slice(0, labelMax - 1)}…` : title}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      {!compact && <p className="mt-2 text-xs text-muted">{t("Bir noktaya tıkla, belge açılır. Noktanın rengi klasörünün rengidir.")}</p>}
    </div>
  );
}
