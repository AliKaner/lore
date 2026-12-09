// Where a small floating box (the selection toolbar, a note) goes relative
// to some selected words: above or below them, centred on the line it
// touches, and always whole inside the viewport.

export interface FloatingAnchor {
  // The top of the selection's first line and the bottom of its last, with the
  // horizontal middle of each.
  top: { x: number; y: number };
  bottom: { x: number; y: number };
}

export interface FloatingPlacement {
  left: number;
  top: number;
  side: "above" | "below";
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), Math.max(min, max));

// `prefer` is where the box would like to be; it goes to the other side only
// when it does not fit there and does fit on the other.
export function placeFloating(
  anchor: FloatingAnchor,
  size: { width: number; height: number },
  viewport: { width: number; height: number },
  prefer: "above" | "below",
  gap: number,
  margin = 8,
): FloatingPlacement {
  const aboveTop = anchor.top.y - gap - size.height;
  const belowTop = anchor.bottom.y + gap;
  const fitsAbove = aboveTop >= margin;
  const fitsBelow = belowTop + size.height <= viewport.height - margin;
  const side = prefer === "above" ? (fitsAbove || !fitsBelow ? "above" : "below") : fitsBelow || !fitsAbove ? "below" : "above";
  const x = side === "above" ? anchor.top.x : anchor.bottom.x;
  return {
    left: clamp(x - size.width / 2, margin, viewport.width - size.width - margin),
    top: clamp(side === "above" ? aboveTop : belowTop, margin, viewport.height - size.height - margin),
    side,
  };
}

// The anchor of a range of text: the middle of its first line's top and of its
// last line's bottom, in viewport coordinates. Null when the words are not on
// screen (scrolled away, or gone from the page).
export function anchorOfRange(range: Range): FloatingAnchor | null {
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
  const first = rects[0];
  const last = rects[rects.length - 1];
  if (!first || !last || last.bottom < 0 || first.top > window.innerHeight) return null;
  return {
    top: { x: first.left + first.width / 2, y: first.top },
    bottom: { x: last.left + last.width / 2, y: last.bottom },
  };
}
