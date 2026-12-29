// The colours of a character class (convex/characterClasses.ts): each hue in
// three shades, and a few metals that shine. Plain data, read by the server to
// validate and by the page to draw. The id of a hue's middle shade is the
// hue's own name.

export const CLASS_HUES = [
  { id: "red", label: "Kırmızı", shades: ["#ef7d74", "#d33a32", "#8f1f1c"] },
  { id: "rose", label: "Gül", shades: ["#ee9aa8", "#d9576b", "#93293d"] },
  { id: "pink", label: "Pembe", shades: ["#ef9bd0", "#d4489c", "#8d2566"] },
  { id: "violet", label: "Mor", shades: ["#b79ae8", "#8b63d6", "#533494"] },
  { id: "indigo", label: "Lacivert", shades: ["#8b93e0", "#4b55b8", "#262d6e"] },
  { id: "sky", label: "Mavi", shades: ["#85bdf0", "#3d8bd9", "#1f578f"] },
  { id: "teal", label: "Turkuaz", shades: ["#75ccc4", "#2f9d95", "#17605b"] },
  { id: "lime", label: "Yeşil", shades: ["#a5cc75", "#6fa23b", "#3f6320"] },
  { id: "amber", label: "Kehribar", shades: ["#f0bb6e", "#d98a2b", "#8f5610"] },
  { id: "orange", label: "Turuncu", shades: ["#f7a070", "#e8632b", "#9a3a11"] },
  { id: "brown", label: "Kahverengi", shades: ["#bc977c", "#8a5f43", "#523522"] },
  { id: "slate", label: "Gri", shades: ["#adb4c0", "#7b8494", "#3b414d"] },
] as const;

// Dark edge, highlight, body, highlight, dark edge: read as polished metal.
// `text` is the solid tone for names written in the metal's colour.
export const CLASS_METALS = [
  { id: "gold", label: "Altın", text: "#9a7212", stops: ["#8a6510", "#fff2b0", "#d9a82a", "#ffe58a", "#9c7314"] },
  { id: "silver", label: "Gümüş", text: "#6d747f", stops: ["#7b828d", "#ffffff", "#b9c0ca", "#f1f3f6", "#858c97"] },
  { id: "bronze", label: "Bronz", text: "#855024", stops: ["#6b3d17", "#f0c090", "#a96a34", "#dfa56f", "#74431b"] },
  { id: "copper", label: "Bakır", text: "#a24a2a", stops: ["#80321a", "#ffc2a3", "#c8653e", "#f7a582", "#8c3a1f"] },
  { id: "platinum", label: "Platin", text: "#55707f", stops: ["#5f7a89", "#f4fbff", "#a9c2cf", "#e6f3f9", "#688393"] },
  { id: "rosegold", label: "Roze altın", text: "#a4586a", stops: ["#8f4a5a", "#ffe0e0", "#cf8a93", "#f7c4c6", "#985363"] },
] as const;

export const SHADE_NAMES = ["light", "base", "dark"] as const;

// "rose-light", "rose", "rose-dark".
export const shadeId = (hue: string, shade: number) => (shade === 1 ? hue : `${hue}-${SHADE_NAMES[shade]}`);

export const CLASS_COLOR_IDS: string[] = [
  ...CLASS_HUES.flatMap((hue) => hue.shades.map((_, shade) => shadeId(hue.id, shade))),
  ...CLASS_METALS.map((metal) => metal.id),
];

export type ClassColor = {
  // The solid tone.
  hex: string;
  // Only for metals: the shine.
  shine: string | null;
};

export function classColor(id: string | null | undefined): ClassColor | null {
  const metal = CLASS_METALS.find((m) => m.id === id);
  if (metal) return { hex: metal.text, shine: `linear-gradient(135deg, ${metal.stops.map((c, i) => `${c} ${i * 25}%`).join(", ")})` };
  for (const hue of CLASS_HUES) {
    const shade = hue.shades.findIndex((_, i) => shadeId(hue.id, i) === id);
    if (shade !== -1) return { hex: hue.shades[shade], shine: null };
  }
  return null;
}

// A name in the class's colour: pulled toward the text colour, so pale shades
// stay readable on any theme.
export function classInk(id: string | null | undefined): string | undefined {
  const color = classColor(id);
  return color ? `color-mix(in srgb, ${color.hex} 75%, var(--foreground))` : undefined;
}
