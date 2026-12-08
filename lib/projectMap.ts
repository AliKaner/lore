// Where each document sits on the project's map: documents are dots, links are
// lines. A small force layout — linked documents pull together, all of them push
// apart — settled once, the same way every time.

export type MapNode = { id: string };
export type MapEdge = { from: string; to: string };
export type Placed = { id: string; x: number; y: number };

// Positions in 0..1 for each node.
export function layoutMap(nodes: MapNode[], edges: MapEdge[]): Placed[] {
  const n = nodes.length;
  if (n === 0) return [];
  if (n === 1) return [{ id: nodes[0].id, x: 0.5, y: 0.5 }];
  const index = new Map(nodes.map((node, i) => [node.id, i]));
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  // Start on a ring, so the result never depends on chance.
  for (let i = 0; i < n; i++) {
    const angle = (2 * Math.PI * i) / n;
    px[i] = 0.5 + 0.35 * Math.cos(angle);
    py[i] = 0.5 + 0.35 * Math.sin(angle);
  }
  const pairs = edges
    .map((edge) => [index.get(edge.from), index.get(edge.to)] as const)
    .filter((pair): pair is readonly [number, number] => pair[0] !== undefined && pair[1] !== undefined && pair[0] !== pair[1]);
  const ideal = Math.sqrt(1 / n) * 0.9;
  const rounds = n > 200 ? 80 : 220;
  for (let round = 0; round < rounds; round++) {
    const cooling = 1 - round / rounds;
    const fx = new Float64Array(n);
    const fy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = px[i] - px[j];
        let dy = py[i] - py[j];
        let d2 = dx * dx + dy * dy;
        if (d2 < 1e-9) {
          dx = 1e-3 * (i - j);
          dy = 1e-3;
          d2 = dx * dx + dy * dy;
        }
        const d = Math.sqrt(d2);
        const push = (ideal * ideal) / d;
        fx[i] += (dx / d) * push;
        fy[i] += (dy / d) * push;
        fx[j] -= (dx / d) * push;
        fy[j] -= (dy / d) * push;
      }
    }
    for (const [a, b] of pairs) {
      const dx = px[a] - px[b];
      const dy = py[a] - py[b];
      const d = Math.sqrt(dx * dx + dy * dy) || 1e-6;
      const pull = (d * d) / ideal;
      fx[a] -= (dx / d) * pull;
      fy[a] -= (dy / d) * pull;
      fx[b] += (dx / d) * pull;
      fy[b] += (dy / d) * pull;
    }
    for (let i = 0; i < n; i++) {
      // A little pull to the middle keeps loose documents from drifting away.
      fx[i] += (0.5 - px[i]) * 0.6 * ideal;
      fy[i] += (0.5 - py[i]) * 0.6 * ideal;
      const mag = Math.sqrt(fx[i] * fx[i] + fy[i] * fy[i]) || 1;
      const step = Math.min(mag, 0.05 * cooling + 0.002);
      px[i] += (fx[i] / mag) * step;
      py[i] += (fy[i] / mag) * step;
    }
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    minX = Math.min(minX, px[i]);
    maxX = Math.max(maxX, px[i]);
    minY = Math.min(minY, py[i]);
    maxY = Math.max(maxY, py[i]);
  }
  const w = maxX - minX || 1;
  const h = maxY - minY || 1;
  return nodes.map((node, i) => ({ id: node.id, x: (px[i] - minX) / w, y: (py[i] - minY) / h }));
}

// The documents a given one is tied to, either way.
export function neighboursOf(id: string, edges: MapEdge[]): Set<string> {
  const out = new Set<string>();
  for (const edge of edges) {
    if (edge.from === id) out.add(edge.to);
    else if (edge.to === id) out.add(edge.from);
  }
  return out;
}
