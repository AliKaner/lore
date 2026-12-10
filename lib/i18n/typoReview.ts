import type { Entry } from "@/lib/translate";

// Reporting spelling mistakes in a shared writing, and the writers' review of them.
export const TYPO_REVIEW: Record<string, Entry> = {
  // Reader: reporting
  "Yazım hatası bildir": "Report a spelling mistake",
  "Doğru yazım": "Correct spelling",
  "İstersen kısa bir not ekle…": "Add a short note if you like…",
  "Yazara not": "Note to the writer",
  "Önerin yazara gönderildi.": "Your suggestion was sent to the writer.",

  // Writers: reviewing
  "Bu bölümün metnini yazarı değiştirebilir.": "Only this chapter's author can change its text.",
  "Gördüm": "Seen",
  "Kabul edildi": "Accepted",
  "Bekleyen öneri kalmadı.": "No suggestions are waiting.",
};
