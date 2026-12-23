import {
  Almendra,
  Audiowide,
  Cinzel,
  Cinzel_Decorative,
  Cormorant_Garamond,
  EB_Garamond,
  Exo_2,
  Grenze_Gotisch,
  Great_Vibes,
  Jim_Nightshade,
  Literata,
  Marcellus,
  Metamorphous,
  Michroma,
  My_Soul,
  Oxanium,
  Pinyon_Script,
  Pirata_One,
  Playfair_Display,
  Sancreek,
  Texturina,
} from "next/font/google";

// Every face is Latin script and carries latin-ext, so Turkish (ğ ş ı İ ç ö ü)
// and the accents of the other European languages draw in the face itself;
// vietnamese is added wherever Google has it. The families the page always
// uses (Literata, Garamond) are preloaded; the choosable ones are not: the
// browser fetches a family's file only when text on the page is set in it.
// The catalog that names them is lib/fonts.ts.

const garamond = EB_Garamond({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  style: ["normal", "italic"],
  variable: "--font-garamond",
});
const literata = Literata({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-literata",
});

const cormorant = Cormorant_Garamond({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext", "vietnamese"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
});
const playfair = Playfair_Display({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext", "vietnamese"],
  style: ["normal", "italic"],
  variable: "--font-playfair",
});
const marcellus = Marcellus({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext"],
  weight: "400",
  variable: "--font-marcellus",
});
const cinzel = Cinzel({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext"],
  variable: "--font-cinzel",
});
const grenze = Grenze_Gotisch({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext", "vietnamese"],
  variable: "--font-grenze",
});
const texturina = Texturina({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext", "vietnamese"],
  variable: "--font-texturina",
});
const pirata = Pirata_One({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext"],
  weight: "400",
  variable: "--font-pirata",
});
const almendra = Almendra({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
  style: ["normal", "italic"],
  variable: "--font-almendra",
});
const metamorphous = Metamorphous({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext"],
  weight: "400",
  variable: "--font-metamorphous",
});
const cinzelDecorative = Cinzel_Decorative({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
  variable: "--font-cinzel-decorative",
});
const pinyon = Pinyon_Script({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext", "vietnamese"],
  weight: "400",
  variable: "--font-pinyon",
});
const greatVibes = Great_Vibes({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext", "vietnamese"],
  weight: "400",
  variable: "--font-great-vibes",
});
const exo = Exo_2({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext", "vietnamese"],
  style: ["normal", "italic"],
  variable: "--font-exo",
});
const oxanium = Oxanium({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext"],
  variable: "--font-oxanium",
});
const michroma = Michroma({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext"],
  weight: "400",
  variable: "--font-michroma",
});
const audiowide = Audiowide({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext"],
  weight: "400",
  variable: "--font-audiowide",
});

const sancreek = Sancreek({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext"],
  weight: "400",
  variable: "--font-sancreek",
});
const jimNightshade = Jim_Nightshade({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext"],
  weight: "400",
  variable: "--font-jim-nightshade",
});
const mySoul = My_Soul({
  preload: false,
  display: "swap",
  subsets: ["latin", "latin-ext", "vietnamese"],
  weight: "400",
  variable: "--font-my-soul",
});

// The class that defines every family's CSS variable, for the <html> element.
export const fontVariables = [
  garamond,
  literata,
  cormorant,
  playfair,
  marcellus,
  cinzel,
  grenze,
  texturina,
  pirata,
  almendra,
  metamorphous,
  cinzelDecorative,
  pinyon,
  greatVibes,
  exo,
  oxanium,
  michroma,
  audiowide,
  sancreek,
  jimNightshade,
  mySoul,
]
  .map((font) => font.variable)
  .join(" ");
