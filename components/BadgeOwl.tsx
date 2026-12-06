import { BADGE_OWL_MARKUP } from "@/lib/badgeOwls";

// A badge's owl: the mascot in the pose and with the prop that fits the badge,
// painted from the theme like every other owl. The SVG markup is our own
// generated static text (lib/badgeOwls.ts), never user input.
export function BadgeOwl({
  id,
  locked = false,
  className = "",
}: {
  id: string;
  locked?: boolean;
  className?: string;
}) {
  const markup = BADGE_OWL_MARKUP[locked ? "locked" : id];
  if (!markup) return null;
  return (
    <svg
      viewBox="-6 12 212 222"
      aria-hidden="true"
      focusable="false"
      className={`owl-svg badge-owl ${locked ? "badge-owl--locked" : ""} ${className}`}
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}
