import type { Entry } from "@/lib/translate";

export const WISHLIST: Record<string, Entry> = {
  // The page and its promise
  "En çok beğenilen istek, bir sonraki güncellemede yapılır.": "The most liked request gets built in the next update.",
  "Henüz bir istek yok. İlkini sen paylaş, sıradaki sen ol.": "No requests yet. Post the first one and be next in line.",
  "Şu an sırada": "Next in line",
  "{n} beğeni": (v) => String(v.n) === "1" ? `${v.n} like` : `${v.n} likes`,
  "{n} yorum": (v) => String(v.n) === "1" ? `${v.n} comment` : `${v.n} comments`,
  "Sırala": "Sort",
  "En çok beğenilenler": "Most liked",
  "Yeni": "New",
  "+ Yeni istek": "+ New request",
  "Kategori": "Category",
  "Tüm kategoriler": "All categories",
  "Tüm durumlar": "All statuses",
  "Henüz bir istek yok": "No requests yet",
  "Bu süzgece uyan istek yok": "No request matches this filter",
  "Booktions’ta görmek istediğin bir şey mi var? Yaz, herkes oylasın.": "Is there something you'd like to see in Booktions? Write it down and let everyone vote.",

  // Categories and statuses
  "Yeni özellik": "New feature",
  "İyileştirme": "Improvement",
  "Yazma deneyimi": "Writing experience",
  "Oylamada": "Open for votes",
  "Planlandı": "Planned",
  "Yapılıyor": "In progress",
  "Tamamlandı": "Done",
  "Reddedildi": "Declined",

  // Voting
  "Beğen": "Like",
  "Beğenmekten vazgeç": "Remove your like",
  "Bu istek kapandı, artık oy verilemez.": "This request is closed; it can't be voted on any more.",

  // The new request form
  "İstek paylaşıldı.": "Request posted.",
  "İsteğin başlığı": "Title of your request",
  "Ne istiyorsun? Neden işine yarar, nasıl çalışmasını beklersin?": "What do you want? Why would it help, and how should it work?",
  "İsteği paylaş": "Post request",
  "Paylaşılıyor…": "Posting…",

  // A request and its comments
  "İstek listesine dön": "Back to the wish list",
  "Bu istek bulunamadı": "This request wasn't found",
  "Silinmiş ya da hiç var olmamış olabilir.": "It may have been deleted, or never existed.",
  "İstek silindi.": "Request deleted.",
  "Durumu değiştir": "Change status",
  "Durum güncellendi.": "Status updated.",
  "Bu istek, oyları ve yorumlarıyla birlikte silinsin mi?": "Delete this request along with its votes and comments?",
  "İsteği sil": "Delete request",
  "Bir yorum yaz…": "Write a comment…",

  // Errors from the server
  "Başlık en az 4 karakter olmalı.": "The title must be at least 4 characters.",
  "Başlık en fazla 120 karakter olabilir.": "The title can be at most 120 characters.",
  "İsteğini biraz daha anlat (en az 10 karakter).": "Tell us a bit more about your request (at least 10 characters).",
  "İstek metni en fazla 4000 karakter olabilir.": "The request text can be at most 4000 characters.",
  "Bugün çok fazla istek paylaştın, yarın tekrar dene.": "You've posted a lot of requests today, try again tomorrow.",
  "İstek bulunamadı.": "Request not found.",
  "Tamamlanan ya da reddedilen isteklere oy verilemez.": "Completed or declined requests can't be voted on.",
  "Yorum en fazla 2000 karakter olabilir.": "A comment can be at most 2000 characters.",
  "Çok hızlı yorum yazıyorsun, birazdan tekrar dene.": "You're commenting too fast, try again in a moment.",
  "Bu yorumu yalnızca yazarı ya da bir yönetici silebilir.": "Only its author or an admin can delete this comment.",
  "Bu isteği yalnızca yazarı ya da bir yönetici silebilir.": "Only its author or an admin can delete this request.",
};
