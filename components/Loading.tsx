import { Busy, SkeletonLines } from "@/components/Skeleton";
import { useT } from "@/lib/i18n";

// Inline "waiting for data": a few shimmering lines in place of the text that
// is coming (the label is kept for screen readers).
export default function Loading({ label }: { label?: string }) {
  const t = useT();
  label ??= t("Yükleniyor…");
  return (
    <Busy label={label} className="max-w-md">
      <SkeletonLines lines={3} />
    </Busy>
  );
}
