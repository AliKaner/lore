import type { Entry } from "@/lib/translate";

// Discover's sorting and filters, and whether a writing is finished
// (convex/books.ts, convex/popularity.ts).
export const DISCOVER: Record<string, Entry> = {
  // Sorting the shelf
  "Popüler": "Popular",
  "Yükselenler": "Rising",
  "Tamamlananlar": "Completed",
  "Edebî türe göre filtrele": "Filter by genre",
  "Bu seçimle eşleşen bir yazı yok.": "No writing matches this selection.",

  // Finished or not ("Tamamlandı" is in the wish list's statuses)
  "Devam ediyor": "Ongoing",
  "Yazıyı bitirdiysen işaretle; Keşfet'te Tamamlananlar arasında görünür.": "Mark it once you've finished writing; it shows up under Completed in Discover.",
};
