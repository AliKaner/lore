// A character's "Boyu" field is free text ("1,78 m", "190 cm", "2m"), not a
// number — this pulls a height in metres out of it for a "taller than"
// search, best-effort, or null when nothing sensible is there.
export function parseHeightMeters(value: string | undefined): number | null {
  if (!value) return null;
  const match = value.match(/(\d+(?:[.,]\d+)?)\s*(mm|cm|m)?/i);
  if (!match) return null;
  const n = Number.parseFloat(match[1].replace(",", "."));
  if (!Number.isFinite(n)) return null;
  const unit = match[2]?.toLowerCase();
  if (unit === "mm") return n / 1000;
  if (unit === "cm") return n / 100;
  // No unit and a value over 10 almost always means centimetres (e.g. "180").
  if (!unit && n > 10) return n / 100;
  return n;
}
