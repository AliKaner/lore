import type { Genre } from "@/convex/writingKinds";

export const GENRE_ORDER: Genre[] = ["fantasy", "sciFi", "romance", "mystery", "horror", "historical"];

export const GENRE_LABELS: Record<Genre, string> = {
  fantasy: "Fantastik",
  sciFi: "Bilim kurgu",
  romance: "Romantik",
  mystery: "Gizem",
  horror: "Korku",
  historical: "Tarihi",
};
