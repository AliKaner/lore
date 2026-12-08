import type { LucideIcon } from "lucide-react";
import type { ProjectIcon as IconKey } from "@/convex/projectStyle";
import { ICON_COMPONENTS, colorHex } from "@/lib/projectStyle";

// A folder's or document's icon in its colour; `fallback` draws when none was chosen.
export default function ProjectIcon({
  icon,
  color,
  fallback: Fallback,
  className,
}: {
  icon: string | null | undefined;
  color: string | null | undefined;
  fallback: LucideIcon;
  className?: string;
}) {
  const known = icon && icon in ICON_COMPONENTS ? ICON_COMPONENTS[icon as IconKey] : null;
  const Icon = known ?? Fallback;
  return <Icon aria-hidden="true" className={className} style={{ color: colorHex(color) ?? undefined }} />;
}
