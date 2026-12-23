// Where the people of a relationship web stand, and how the lines between
// them run. A web with parents or mentors is drawn as a tree, one row per
// generation; one with only ties between equals is drawn as rings around
// its best-connected person. Deterministic, so the picture doesn't jump.

export const NODE_W = 164;
export const NODE_H = 56;
const GAP_X = 128;
const ROW_H = 150;
const PART_GAP = 90;

export type Point = { x: number; y: number };
export type Link = { from: string; to: string; hierarchy: boolean };

type Neighbour = { id: string; step: number };

function neighbours(ids: string[], links: Link[]) {
  const map = new Map<string, Neighbour[]>(ids.map((id) => [id, []]));
  for (const link of links) {
    if (link.from === link.to || !map.has(link.from) || !map.has(link.to)) continue;
    map.get(link.from)!.push({ id: link.to, step: link.hierarchy ? 1 : 0 });
    map.get(link.to)!.push({ id: link.from, step: link.hierarchy ? -1 : 0 });
  }
  return map;
}

// The groups that have no line to each other, biggest first.
function components(ids: string[], near: Map<string, Neighbour[]>): string[][] {
  const seen = new Set<string>();
  const parts: string[][] = [];
  for (const start of ids) {
    if (seen.has(start)) continue;
    const part = [start];
    seen.add(start);
    for (let i = 0; i < part.length; i++) {
      for (const next of near.get(part[i])!) {
        if (seen.has(next.id)) continue;
        seen.add(next.id);
        part.push(next.id);
      }
    }
    parts.push(part);
  }
  return parts.sort((a, b) => b.length - a.length);
}

// Items that must keep their order and stand at least `gap` apart, each as
// close as it can to where it wants to be.
function spread(wanted: number[], gap: number): number[] {
  const low: number[] = [];
  wanted.forEach((x, i) => low.push(i === 0 ? x : Math.max(x, low[i - 1] + gap)));
  const high = new Array<number>(wanted.length);
  for (let i = wanted.length - 1; i >= 0; i--) {
    high[i] = i === wanted.length - 1 ? wanted[i] : Math.min(wanted[i], high[i + 1] - gap);
  }
  return low.map((x, i) => (x + high[i]) / 2);
}

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;

function tree(part: string[], near: Map<string, Neighbour[]>): Map<string, Point> {
  // Rows: a child or pupil one below, equals on the same one. Parent lines
  // are followed first, so they decide when two paths disagree.
  const rank = new Map<string, number>([[part[0], 0]]);
  const order = [part[0]];
  while (order.length < part.length) {
    let found: { id: string; row: number } | null = null;
    for (const hierarchyOnly of [true, false]) {
      // The latest one placed first, so a chain of friends stays side by side.
      for (let i = order.length - 1; i >= 0 && !found; i--) {
        const next = near.get(order[i])!.find((n) => !rank.has(n.id) && (!hierarchyOnly || n.step !== 0));
        if (next) found = { id: next.id, row: rank.get(order[i])! + next.step };
      }
      if (found) break;
    }
    if (!found) break;
    rank.set(found.id, found.row);
    order.push(found.id);
  }

  const rows = new Map<number, string[]>();
  for (const id of order) rows.set(rank.get(id)!, [...(rows.get(rank.get(id)!) ?? []), id]);
  const levels = [...rows.keys()].sort((a, b) => a - b);
  const step = NODE_W + GAP_X;
  const x = new Map<string, number>();
  for (const level of levels) {
    const row = rows.get(level)!;
    row.forEach((id, i) => x.set(id, (i - (row.length - 1) / 2) * step));
  }

  const across = (id: string) => near.get(id)!.filter((n) => rank.get(n.id) !== rank.get(id));
  for (let sweep = 0; sweep < 8; sweep++) {
    const list = sweep % 2 === 0 ? levels : [...levels].reverse();
    for (const level of list) {
      const wish = new Map(rows.get(level)!.map((id) => [id, across(id).length ? mean(across(id).map((n) => x.get(n.id)!)) : x.get(id)!]));
      // Reordering only early on, so the last sweeps settle.
      const row = rows.get(level)!;
      if (sweep < 4) row.sort((a, b) => wish.get(a)! - wish.get(b)!);
      spread(
        row.map((id) => wish.get(id)!),
        step,
      ).forEach((value, i) => x.set(row[i], value));
    }
  }

  return new Map(part.map((id) => [id, { x: x.get(id)!, y: (rank.get(id)! - levels[0]) * ROW_H }]));
}

function rings(part: string[], near: Map<string, Neighbour[]>, root?: string): Map<string, Point> {
  const center = root && part.includes(root) ? root : [...part].sort((a, b) => near.get(b)!.length - near.get(a)!.length)[0];
  const children = new Map<string, string[]>(part.map((id) => [id, []]));
  const depth = new Map([[center, 0]]);
  const queue = [center];
  for (let i = 0; i < queue.length; i++) {
    for (const next of near.get(queue[i])!) {
      if (depth.has(next.id)) continue;
      depth.set(next.id, depth.get(queue[i])! + 1);
      children.get(queue[i])!.push(next.id);
      queue.push(next.id);
    }
  }
  const leaves = (id: string): number => children.get(id)!.reduce((sum, child) => sum + leaves(child), 0) || 1;
  // Wide enough that a crowded first ring doesn't pile up.
  const crowd = (leaves(center) * (NODE_W + 24)) / (Math.PI * 2);
  const rx = Math.max(NODE_W + 110, crowd);
  const ry = Math.max(NODE_H + 100, crowd * 0.62);

  const out = new Map<string, Point>([[center, { x: 0, y: 0 }]]);
  const place = (id: string, from: number, to: number) => {
    const total = leaves(id);
    let at = from;
    for (const child of children.get(id)!) {
      const share = ((to - from) * leaves(child)) / total;
      const angle = at + share / 2;
      const d = depth.get(child)!;
      out.set(child, { x: Math.cos(angle) * rx * d, y: Math.sin(angle) * ry * d });
      place(child, at, at + share);
      at += share;
    }
  };
  // The first branch starts to the left, so two of them lie on a level line.
  const first = children.get(center)![0];
  const start = first ? Math.PI - (Math.PI * leaves(first)) / leaves(center) : 0;
  place(center, start, start + Math.PI * 2);
  return out;
}

const box = (points: Point[]) => {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  return { left: Math.min(...xs) - NODE_W / 2, right: Math.max(...xs) + NODE_W / 2, top: Math.min(...ys) - NODE_H / 2, bottom: Math.max(...ys) + NODE_H / 2 };
};

// The centre of every card. Separate groups stand next to each other and
// wrap to a new line when the row gets much wider than the frame.
export function layoutGraph(ids: string[], links: Link[], aspect = 2, root?: string): Map<string, Point> {
  const near = neighbours(ids, links);
  const parts = components(ids, near).map((part) => {
    const isTree = part.some((id) => near.get(id)!.some((n) => n.step !== 0));
    const points = isTree ? tree(part, near) : rings(part, near, root);
    return { points, box: box([...points.values()]) };
  });

  const area = parts.reduce((sum, p) => sum + (p.box.right - p.box.left + PART_GAP) * (p.box.bottom - p.box.top + PART_GAP), 0);
  const limit = Math.sqrt(area * aspect) * 1.2;
  const out = new Map<string, Point>();
  let left = 0;
  let top = 0;
  let tallest = 0;
  for (const part of parts) {
    const w = part.box.right - part.box.left;
    if (left > 0 && left + w > limit) {
      left = 0;
      top += tallest + PART_GAP;
      tallest = 0;
    }
    for (const [id, p] of part.points) out.set(id, { x: p.x - part.box.left + left, y: p.y - part.box.top + top });
    left += w + PART_GAP;
    tallest = Math.max(tallest, part.box.bottom - part.box.top);
  }
  return out;
}

export type Route = { d: string; mid: Point; bounds: Point[] };

// Where the line from a card's centre towards `to` leaves the card.
function exit(from: Point, to: Point, pad: number): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const s = Math.min((NODE_W / 2 + pad) / Math.abs(dx || 1e-6), (NODE_H / 2 + pad) / Math.abs(dy || 1e-6));
  return { x: from.x + dx * s, y: from.y + dy * s };
}

function cubic(a: Point, c1: Point, c2: Point, b: Point): Route {
  const mid = { x: (a.x + 3 * c1.x + 3 * c2.x + b.x) / 8, y: (a.y + 3 * c1.y + 3 * c2.y + b.y) / 8 };
  return { d: `M${a.x},${a.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${b.x},${b.y}`, mid, bounds: [a, mid, b] };
}

// The line between two cards. `lane` fans out several ties of one pair
// around the middle (0 is the middle); `others` are the cards it may have
// to arch over.
export function route(a: Point, b: Point, lane: number, others: Point[] = []): Route {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.abs(dy) < 1) {
    const [lo, hi] = a.x < b.x ? [a.x, b.x] : [b.x, a.x];
    const blocked = others.some((p) => Math.abs(p.y - a.y) < NODE_H && p.x > lo + 1 && p.x < hi - 1);
    if (blocked) {
      // Over the cards in between, from one top edge to the other.
      const lift = 56 + (hi - lo) * 0.08 + lane * 28;
      const side = Math.sign(dx) * 24;
      const s = { x: a.x + side, y: a.y - NODE_H / 2 - 3 };
      const e = { x: b.x - side, y: b.y - NODE_H / 2 - 3 };
      return cubic(s, { x: s.x + dx * 0.15, y: s.y - lift }, { x: e.x - dx * 0.15, y: e.y - lift }, e);
    }
  }
  if (Math.abs(dy) > NODE_H * 1.6) {
    // Down (or up) the generations.
    const way = Math.sign(dy);
    const s = { x: a.x + lane * 30, y: a.y + way * (NODE_H / 2 + 3) };
    const e = { x: b.x + lane * 30, y: b.y - way * (NODE_H / 2 + 5) };
    const half = (e.y - s.y) / 2;
    return cubic(s, { x: s.x, y: s.y + half }, { x: e.x, y: e.y - half }, e);
  }
  const d = Math.max(1, Math.hypot(dx, dy));
  // Measured from the left end, so the fan stays put whichever way a tie points.
  const way = a.x <= b.x ? 1 : -1;
  const nx = (-dy / d) * way;
  const ny = (dx / d) * way;
  const s = exit(a, b, 3);
  const e = exit(b, a, 5);
  const shift = lane * 26;
  const move = (p: Point) => ({ x: p.x + nx * lane * 14, y: p.y + ny * lane * 14 });
  const s2 = move(s);
  const e2 = move(e);
  const third = (t: number) => ({ x: s2.x + (e2.x - s2.x) * t + nx * shift, y: s2.y + (e2.y - s2.y) * t + ny * shift });
  return cubic(s2, third(1 / 3), third(2 / 3), e2);
}

// The scale and offset that show everything, centred in the frame.
export function fitView(points: Point[], width: number, height: number) {
  if (points.length === 0) return { x: 0, y: 0, k: 1 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const left = Math.min(...xs) - NODE_W / 2;
  const right = Math.max(...xs) + NODE_W / 2;
  const top = Math.min(...ys) - NODE_H / 2;
  const bottom = Math.max(...ys) + NODE_H / 2;
  const k = Math.min(1.15, (width - 64) / (right - left), (height - 96) / (bottom - top));
  return { k, x: width / 2 - ((left + right) / 2) * k, y: height / 2 - ((top + bottom) / 2) * k };
}
