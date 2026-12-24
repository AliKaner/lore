// The typefaces a writer can choose, in one catalog: the plain writing sheet
// (lib/writingLook.ts), the editorial mode (lib/editorial.ts), the chapter
// reader and the PDF all read it. The faces are loaded in app/fonts.ts; each is
// Latin script with latin-ext, so Turkish letters (ğ ş ı İ) and the accents of
// the other European languages are drawn by the face itself.

export type FontGroup = "reading" | "elegant" | "dark" | "ornate" | "scifi";

export const FONT_GROUPS: { id: FontGroup; label: string }[] = [
  { id: "reading", label: "Okuma yazıları" },
  { id: "elegant", label: "Zarif" },
  { id: "dark", label: "Karanlık ve gotik" },
  { id: "ornate", label: "Süslü ve el yazısı" },
  { id: "scifi", label: "Bilim kurgu" },
];

export type FontOption = {
  id: string;
  // A family's name is shown as it is; the generic ones are translated.
  label: string;
  css: string;
  group: FontGroup;
  // Too ornate to read a chapter in: offered for titles only.
  titleOnly?: boolean;
  // Sizes a face against the others: a wide or small-bodied one reads smaller
  // or larger than its number says.
  scale: number;
};

export const FONTS = [
  { id: "literata", label: "Literata", css: "var(--font-literata), Georgia, serif", group: "reading", scale: 1 },
  { id: "garamond", label: "Garamond", css: "var(--font-garamond), Garamond, Georgia, serif", group: "reading", scale: 1.12 },
  { id: "serif", label: "Klasik serif", css: "Georgia, 'Times New Roman', serif", group: "reading", scale: 1 },
  { id: "sans", label: "Sade (sans)", css: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif", group: "reading", scale: 0.95 },
  { id: "mono", label: "Daktilo", css: "ui-monospace, 'Courier New', monospace", group: "reading", scale: 0.9 },

  { id: "cormorant", label: "Cormorant Garamond", css: "var(--font-cormorant), 'Cormorant Garamond', Garamond, Georgia, serif", group: "elegant", scale: 1.18 },
  { id: "playfair", label: "Playfair Display", css: "var(--font-playfair), 'Playfair Display', Georgia, serif", group: "elegant", scale: 0.95 },
  { id: "marcellus", label: "Marcellus", css: "var(--font-marcellus), Marcellus, Georgia, serif", group: "elegant", scale: 1 },

  { id: "cinzel", label: "Cinzel", css: "var(--font-cinzel), Cinzel, 'Times New Roman', serif", group: "dark", scale: 0.9 },
  { id: "grenze", label: "Grenze Gotisch", css: "var(--font-grenze), 'Grenze Gotisch', 'Times New Roman', serif", group: "dark", scale: 1.15 },
  { id: "texturina", label: "Texturina", css: "var(--font-texturina), Texturina, 'Times New Roman', serif", group: "dark", scale: 0.95 },
  { id: "pirata", label: "Pirata One", css: "var(--font-pirata), 'Pirata One', 'Times New Roman', serif", group: "dark", titleOnly: true, scale: 1.1 },
  { id: "almendra", label: "Almendra", css: "var(--font-almendra), Almendra, Georgia, serif", group: "dark", scale: 1 },
  { id: "metamorphous", label: "Metamorphous", css: "var(--font-metamorphous), Metamorphous, Georgia, serif", group: "dark", scale: 0.95 },
  { id: "sancreek", label: "Sancreek", css: "var(--font-sancreek), Sancreek, Georgia, serif", group: "dark", titleOnly: true, scale: 0.95 },
  { id: "jimNightshade", label: "Jim Nightshade", css: "var(--font-jim-nightshade), 'Jim Nightshade', cursive", group: "dark", titleOnly: true, scale: 1.2 },

  { id: "cinzelDecorative", label: "Cinzel Decorative", css: "var(--font-cinzel-decorative), 'Cinzel Decorative', 'Times New Roman', serif", group: "ornate", titleOnly: true, scale: 0.9 },
  { id: "pinyon", label: "Pinyon Script", css: "var(--font-pinyon), 'Pinyon Script', cursive", group: "ornate", titleOnly: true, scale: 1.2 },
  { id: "greatVibes", label: "Great Vibes", css: "var(--font-great-vibes), 'Great Vibes', cursive", group: "ornate", titleOnly: true, scale: 1.2 },
  { id: "mySoul", label: "My Soul", css: "var(--font-my-soul), 'My Soul', cursive", group: "ornate", titleOnly: true, scale: 1.2 },

  { id: "exo", label: "Exo 2", css: "var(--font-exo), 'Exo 2', ui-sans-serif, system-ui, sans-serif", group: "scifi", scale: 0.95 },
  { id: "oxanium", label: "Oxanium", css: "var(--font-oxanium), Oxanium, ui-sans-serif, system-ui, sans-serif", group: "scifi", scale: 0.95 },
  { id: "michroma", label: "Michroma", css: "var(--font-michroma), Michroma, ui-sans-serif, system-ui, sans-serif", group: "scifi", titleOnly: true, scale: 0.8 },
  { id: "audiowide", label: "Audiowide", css: "var(--font-audiowide), Audiowide, ui-sans-serif, system-ui, sans-serif", group: "scifi", titleOnly: true, scale: 0.85 },
] as const satisfies readonly FontOption[];

export type FontId = (typeof FONTS)[number]["id"];

export function isFontId(value: unknown): value is FontId {
  return FONTS.some((font) => font.id === value);
}

// A face by its id; an id that is not (or no longer) in the catalog gives the
// fallback, so a saved choice never breaks the page.
export function fontById(id: unknown, fallback: FontId = "literata"): FontOption {
  return FONTS.find((font) => font.id === id) ?? FONTS.find((font) => font.id === fallback)!;
}
