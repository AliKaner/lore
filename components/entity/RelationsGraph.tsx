"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import Link from "next/link";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { useT } from "@/lib/i18n";
import { iconButton, pillInactive } from "@/lib/ui";
import { fitView, layoutGraph, NODE_H, NODE_W, route, type Point } from "@/lib/graphLayout";

type Web = NonNullable<FunctionReturnType<typeof api.family.web>>;

// How each kind of link looks. Directed ones (love, hate, a mentor, a
// parent) get an arrow; the others are drawn once per pair.
const KINDS: Record<string, { label: string; color: string; dash?: string; directed: boolean }> = {
  parent: { label: "Ebeveyn", color: "var(--sapphire)", directed: true },
  spouse: { label: "Eş", color: "var(--accent)", directed: false },
  friends: { label: "Arkadaş", color: "#4f8f6a", directed: false },
  loves: { label: "Aşk", color: "#c0587a", directed: true },
  enemies: { label: "Düşman", color: "#b42318", dash: "6 4", directed: false },
  hates: { label: "Nefret", color: "#7a1f1f", dash: "2 4", directed: true },
  rivals: { label: "Rakip", color: "#c2410c", dash: "8 3 2 3", directed: false },
  mentors: { label: "Akıl hocası", color: "var(--caramel-strong)", directed: true },
};
const kindOf = (role: string) => (role === "father" || role === "mother" ? "parent" : role);

type Edge = { from: string; to: string; kind: string; mutual: boolean };
const pairKey = (e: Edge) => [e.from, e.to].sort().join("|");
// Ties that put one person a generation above the other.
const HIERARCHY = new Set(["parent", "mentors"]);

// Pairs drawn once; a love returned becomes one line with both arrows.
function mergeEdges(web: Web): Edge[] {
  const out: Edge[] = [];
  const seen = new Map<string, Edge>();
  for (const e of web.edges) {
    const kind = kindOf(e.role);
    const spec = KINDS[kind];
    if (!spec) continue;
    const pair = [e.from, e.to].sort().join("|");
    const key = `${kind}:${pair}`;
    const existing = seen.get(key);
    if (existing) {
      if (spec.directed && existing.from !== e.from) existing.mutual = true;
      continue;
    }
    // A parent link points parent → child.
    const edge = kind === "parent" ? { from: e.to, to: e.from, kind, mutual: false } : { from: e.from, to: e.to, kind, mutual: !spec.directed };
    seen.set(key, edge);
    out.push(edge);
  }
  return out;
}

export default function RelationsGraph({
  entityId,
  bookId,
  onOpen,
  title,
  height = 440,
  empty = null,
}: {
  entityId?: Id<"entities">;
  bookId?: Id<"books">;
  onOpen?: (id: Id<"entities">) => void;
  title?: string;
  height?: number;
  empty?: ReactNode;
}) {
  const t = useT();
  const web = useQuery(api.family.web, { ...(entityId ? { entityId } : {}), ...(bookId ? { bookId } : {}) });
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [hover, setHover] = useState<string | null>(null);
  // The picture can be zoomed and moved: scale and offset of everything drawn.
  const svg = useRef<SVGSVGElement>(null);
  // Null until the reader moves or zooms: everything fitted in the frame.
  const [moved, setMoved] = useState<{ x: number; y: number; k: number } | null>(null);
  const dragged = useRef(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(Math.max(320, el.clientWidth)));
    observer.observe(el);
    return () => observer.disconnect();
  }, [web]);

  const edges = useMemo(() => (web ? mergeEdges(web) : []), [web]);
  // Placed from every tie, hidden kinds too, so switching one off moves nobody.
  const pos = useMemo(
    () =>
      web
        ? layoutGraph(
            web.nodes.map((n) => n._id as string),
            edges.map((e) => ({ from: e.from, to: e.to, hierarchy: HIERARCHY.has(e.kind) })),
            width / height,
            entityId,
          )
        : new Map<string, Point>(),
    [web, edges, width, height, entityId],
  );
  const fitted = useMemo(() => fitView([...pos.values()], width, height), [pos, width, height]);
  const view = moved ?? fitted;

  function zoomAt(factor: number, cx: number, cy: number) {
    setMoved((current) => {
      const v = current ?? fitted;
      const k = Math.min(3, Math.max(Math.min(0.3, fitted.k), v.k * factor));
      const r = k / v.k;
      return { k, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r };
    });
  }

  // Ctrl/⌘ + wheel (and a trackpad pinch) zooms around the pointer; a plain
  // wheel still scrolls the page.
  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const rect = el.getBoundingClientRect();
      zoomAt(Math.exp(-event.deltaY * 0.01), event.clientX - rect.left, event.clientY - rect.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  function startPan(event: React.PointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    const start = { x: event.clientX, y: event.clientY, vx: view.x, vy: view.y };
    dragged.current = false;
    const move = (e: PointerEvent) => {
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!dragged.current && Math.hypot(dx, dy) < 4) return;
      dragged.current = true;
      setMoved({ k: view.k, x: start.vx + dx, y: start.vy + dy });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      // The click that ends a drag must not open whatever it ended over.
      window.setTimeout(() => (dragged.current = false), 0);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  if (web === undefined) return null;
  if (!web || web.edges.length === 0) return <>{empty}</>;
  const present = [...new Set(edges.map((e) => e.kind))];
  const shown = edges.filter((e) => !hidden.has(e.kind));
  const near = (id: string) => !hover || hover === id || shown.some((e) => (e.from === hover && e.to === id) || (e.to === hover && e.from === id));
  const describe = (o: Edge) => `${t(KINDS[o.kind].label)}${o.mutual && KINDS[o.kind].directed ? ` (${t("karşılıklı")})` : ""}`;
  const faded = (e: Edge) => hover !== null && e.from !== hover && e.to !== hover;
  const cards = [...pos.values()];
  // Each pair's ties fan out side by side and share one caption.
  const pairs = new Map<string, Edge[]>();
  for (const e of shown) pairs.set(pairKey(e), [...(pairs.get(pairKey(e)) ?? []), e]);
  const drawn = [...pairs.values()].flatMap((ties) =>
    ties.flatMap((e, rank) => {
      const a = pos.get(e.from);
      const b = pos.get(e.to);
      if (!a || !b) return [];
      const line = route(a, b, rank - (ties.length - 1) / 2, cards);
      return [{ e, line, caption: rank === 0 ? { at: route(a, b, 0, cards).mid, text: ties.map(describe).join(" · "), color: KINDS[e.kind].color } : null }];
    }),
  );
  // In a crowded web the captions wait for the pointer.
  const alwaysCaption = pairs.size <= 16;

  return (
    <section>
      {title && <h2 className="border-b border-border pb-2 font-display text-2xl">{title}</h2>}
      <div className="mt-4 flex flex-wrap gap-x-2 gap-y-2">
        {present.map((kind) => {
          const spec = KINDS[kind];
          const off = hidden.has(kind);
          return (
            <button
              key={kind}
              type="button"
              aria-pressed={!off}
              onClick={() =>
                setHidden((prev) => {
                  const next = new Set(prev);
                  if (next.has(kind)) next.delete(kind);
                  else next.add(kind);
                  return next;
                })
              }
              className={`${pillInactive} !h-8 !px-3 !text-xs ${off ? "opacity-40" : ""}`}
            >
              <svg width="18" height="6" aria-hidden="true">
                <line x1="1" y1="3" x2="17" y2="3" stroke={spec.color} strokeWidth="2" strokeDasharray={spec.dash} />
              </svg>
              {t(spec.label)}
            </button>
          );
        })}
      </div>
      <div ref={box} className="relative mt-4 overflow-hidden rounded-2xl border border-border bg-background">
        <div className="absolute right-2 top-2 z-10 flex gap-1">
          {(
            [
              [t("Yakınlaştır"), ZoomIn, () => zoomAt(1.25, width / 2, height / 2)],
              [t("Uzaklaştır"), ZoomOut, () => zoomAt(0.8, width / 2, height / 2)],
              [t("Görünümü sıfırla"), Maximize2, () => setMoved(null)],
            ] as const
          ).map(([label, Icon, run]) => (
            <button key={label} type="button" title={label} aria-label={label} onClick={run} className={`${iconButton} !h-8 !w-8 border border-border bg-surface/90 backdrop-blur`}>
              <Icon aria-hidden="true" className="h-4 w-4" />
            </button>
          ))}
        </div>
        <svg
          ref={svg}
          width={width}
          height={height}
          role="img"
          aria-label={title ?? t("İlişki ağı")}
          onPointerDown={startPan}
          onClickCapture={(event) => {
            if (dragged.current) {
              event.stopPropagation();
              event.preventDefault();
            }
          }}
          className="cursor-grab touch-pan-y select-none active:cursor-grabbing"
        >
          <defs>
            {Object.entries(KINDS).map(([kind, spec]) => (
              <marker key={kind} id={`arrow-${kind}`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto-start-reverse">
                <path d="M0,0.5 L10,5 L0,9.5 L2.5,5 z" fill={spec.color} />
              </marker>
            ))}
            <clipPath id="node-clip">
              <circle r="19" />
            </clipPath>
            <pattern id="graph-dots" width="22" height="22" patternUnits="userSpaceOnUse" patternTransform={`translate(${view.x},${view.y}) scale(${view.k})`}>
              <circle cx="1.5" cy="1.5" r="1.1" fill="var(--border-hover)" opacity="0.55" />
            </pattern>
          </defs>
          <rect width={width} height={height} fill="url(#graph-dots)" />
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            {drawn.map(({ e, line }) => {
              const spec = KINDS[e.kind];
              const lit = hover !== null && !faded(e);
              return (
                <path
                  key={`${e.kind}:${e.from}:${e.to}`}
                  d={line.d}
                  fill="none"
                  stroke={spec.color}
                  strokeWidth={lit ? 3 : 2}
                  strokeLinecap="round"
                  strokeDasharray={spec.dash}
                  opacity={faded(e) ? 0.12 : 1}
                  className="transition-[opacity,stroke-width] duration-200"
                  markerEnd={spec.directed ? `url(#arrow-${e.kind})` : undefined}
                  markerStart={spec.directed && e.mutual ? `url(#arrow-${e.kind})` : undefined}
                >
                  <title>{describe(e)}</title>
                </path>
              );
            })}
            {web.nodes.map((node) => {
              const p = pos.get(node._id);
              if (!p) return null;
              const kinds = [...new Set(shown.filter((e) => e.from === node._id || e.to === node._id).map((e) => e.kind))];
              const body = (
                <g
                  transform={`translate(${p.x},${p.y})`}
                  opacity={near(node._id) ? 1 : 0.25}
                  onMouseEnter={() => setHover(node._id)}
                  onMouseLeave={() => setHover(null)}
                  className="cursor-pointer transition-opacity duration-200"
                >
                  <rect x={-NODE_W / 2} y={-NODE_H / 2 + 4} width={NODE_W} height={NODE_H} rx={14} fill="var(--foreground)" opacity={0.06} />
                  <rect
                    x={-NODE_W / 2}
                    y={-NODE_H / 2}
                    width={NODE_W}
                    height={NODE_H}
                    rx={14}
                    fill="var(--surface)"
                    stroke={node.root || hover === node._id ? "var(--caramel)" : "var(--border)"}
                    strokeWidth={node.root ? 2.5 : 1.5}
                  />
                  <g transform={`translate(${-NODE_W / 2 + 28},0)`}>
                    <circle r={19} fill="var(--caramel-soft)" />
                    {node.coverUrl ? (
                      <image href={node.coverUrl} x={-19} y={-19} width={38} height={38} clipPath="url(#node-clip)" preserveAspectRatio="xMidYMid slice" />
                    ) : (
                      <text textAnchor="middle" dy="0.35em" className="fill-[var(--caramel-strong)] font-display text-lg">
                        {node.name.slice(0, 1)}
                      </text>
                    )}
                  </g>
                  <text x={-NODE_W / 2 + 56} y={kinds.length > 0 ? -2 : 5} className="fill-[var(--foreground)] text-[13px] font-medium">
                    <title>{node.name}</title>
                    {node.name.length > 14 ? `${node.name.slice(0, 13)}…` : node.name}
                  </text>
                  {/* One dot for each kind of tie this person has. */}
                  {kinds.map((kind, i) => (
                    <circle key={kind} cx={-NODE_W / 2 + 60 + i * 11} cy={12} r={3.5} fill={KINDS[kind].color} />
                  ))}
                </g>
              );
              if (node.root) return <g key={node._id}>{body}</g>;
              if (bookId) {
                return (
                  <Link key={node._id} href={`/book/${bookId}/world/${node._id}`}>
                    {body}
                  </Link>
                );
              }
              if (onOpen) {
                return (
                  <g key={node._id} onClick={() => onOpen(node._id)}>
                    {body}
                  </g>
                );
              }
              return (
                <Link key={node._id} href={`/world/${node._id}`}>
                  {body}
                </Link>
              );
            })}
            {drawn.map(({ e, caption }) => {
              if (!caption || (hover === null ? !alwaysCaption : faded(e))) return null;
              // About the width of the words at this size.
              const w = caption.text.length * 6 + 26;
              return (
                <g key={pairKey(e)} transform={`translate(${caption.at.x},${caption.at.y})`} className="pointer-events-none">
                  <rect x={-w / 2} y={-10} width={w} height={20} rx={10} fill="var(--surface)" stroke="var(--border)" />
                  <circle cx={-w / 2 + 10} r={3} fill={caption.color} />
                  <text x={6} dy="0.35em" textAnchor="middle" className="fill-[var(--muted)] text-[11px]">
                    {caption.text}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      <p className="mt-2 text-xs text-muted">{t("Sürükleyerek kaydır, Ctrl + tekerlekle yakınlaştır.")}</p>
    </section>
  );
}
