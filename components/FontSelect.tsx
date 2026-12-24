"use client";

import { FONT_GROUPS, FONTS, fontById, type FontId } from "@/lib/fonts";
import { useT } from "@/lib/i18n";
import Select from "@/components/Select";

// One typeface chooser for every place that offers fonts: the catalog's
// families in groups, each named in its own face, with a preview of the chosen
// one below. Ornate faces that are too hard to read a chapter in are offered
// for titles only.
export default function FontSelect({
  value,
  onChange,
  forTitle = false,
  preview = true,
  ariaLabel,
  className,
}: {
  value: FontId;
  onChange: (id: FontId) => void;
  forTitle?: boolean;
  // The chosen face's name, shown in itself below the list.
  preview?: boolean;
  ariaLabel: string;
  className: string;
}) {
  const t = useT();
  const current = fontById(value);
  return (
    <>
      <Select
        value={current.id}
        onChange={(event) => onChange(event.target.value as FontId)}
        aria-label={ariaLabel}
        className={className}
      >
        {FONT_GROUPS.map((group) => {
          const fonts = FONTS.filter((font) => font.group === group.id && (forTitle || !("titleOnly" in font) || font.id === current.id));
          if (fonts.length === 0) return null;
          return (
            <optgroup key={group.id} label={t(group.label)}>
              {fonts.map((font) => (
                <option key={font.id} value={font.id} style={{ fontFamily: font.css }}>
                  {t(font.label)}
                  {forTitle && "titleOnly" in font ? ` · ${t("yalnızca başlık")}` : ""}
                </option>
              ))}
            </optgroup>
          );
        })}
      </Select>
      {preview && (
        <span aria-hidden="true" className="mt-1.5 block truncate text-lg leading-tight text-foreground" style={{ fontFamily: current.css }}>
          {t(current.label)} <span className="text-sm text-muted">ĞğŞşİıÇçÖöÜü</span>
        </span>
      )}
    </>
  );
}
