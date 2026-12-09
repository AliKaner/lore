import type { Entry } from "@/lib/translate";
import { one } from "@/lib/i18n/plural";

export const SUPPORT: Record<string, Entry> = {
  // Server errors
  "Bu işlem yalnızca yöneticiler içindir.": "This is for admins only.",
  "Bir mesaj yaz.": "Write a message.",
  "Mesaj en fazla 4000 karakter olabilir.": "A message can be at most 4000 characters.",
  "Çok fazla mesaj gönderdin, birazdan tekrar dene.": "You've sent too many messages, try again shortly.",
  "Önceki mesajların henüz yanıtlanmadı. Ekibin dönmesini bekle, sonra yazmaya devam edebilirsin.":
    "Your earlier messages haven't been answered yet. Wait for the team to reply, then you can keep writing.",
  "Bu konuşma bulunamadı.": "This conversation could not be found.",

  // Shared thread
  "Mesajlar": "Messages",
  "Booktions ekibi": "Booktions team",
  "mesajını yanıtladı": "answered your message",
  "Boşluk: başlat/durdur · ← →: 10 kelime · ↑ ↓: hız · Esc: kapat": "Space: start/stop · ← →: 10 words · ↑ ↓: speed · Esc: close",
  "Enter ile gönder, Shift+Enter ile yeni satır": "Enter to send, Shift+Enter for a new line",

  // Writer page
  "Ekibe yazmak için giriş yap": "Sign in to write to the team",
  "Destek": "Support",
  "Booktions ekibine yaz": "Write to the Booktions team",
  "Bir sorun mu yaşıyorsun, bir fikrin mi var? Mesajını doğrudan ekip okur ve burada yanıtlar.":
    "Having a problem, or an idea? The team reads your message directly and answers here.",
  "Mesajını yaz…": "Write your message…",
  "Henüz bir mesajın yok": "No messages yet",
  "Her mesajı ekibimiz okuyor. Yazdıktan sonra yanıt gelince burada ve üst menüde bir işaret göreceksin.":
    "Our team reads every message. Once you've written, you'll see a mark here and in the top menu when a reply arrives.",
  "Bu konuşma kapatıldı. Yeni bir mesaj yazarsan yeniden açılır.": "This conversation was closed. If you write a new message it opens again.",

  // Admin inbox
  "Yönetim": "Admin",
  "Destek kutusu": "Support inbox",
  "{count} okunmamış mesaj": (v) => `${v.count} unread ${one(v.count) ? "message" : "messages"}`,
  "Okunmamış mesaj yok.": "No unread messages.",
  "Açık konuşmalar": "Open conversations",
  "Kapatılanlar": "Closed",
  "Açık konuşma yok": "No open conversations",
  "Kapalı konuşma yok": "No closed conversations",
  "Yeni mesajlar geldiğinde burada görünür.": "New messages show up here when they arrive.",
  "Bilinmeyen yazar": "Unknown writer",

  // Admin thread
  "Konuşmayı yeniden aç": "Reopen conversation",
  "Konuşmayı kapat": "Close conversation",
  "Bu konuşma kapalı. Yazar yeni bir mesaj gönderirse yeniden açılır.": "This conversation is closed. If the writer sends a new message it opens again.",
  "Yanıtını yaz…": "Write your reply…",
};
