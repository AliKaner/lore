import type { Entry } from "@/lib/translate";
import { count } from "@/lib/i18n/plural";

// Reading lists: a reader's named lists of writings (convex/readingLists.ts).
export const LISTS: Record<string, Entry> = {
  // Adding a writing to a list
  "Listeye ekle": "Add to list",
  "Okuma listelerim": "My reading lists",
  "Henüz listen yok. Aşağıdan ilkini oluştur.": "You have no lists yet. Create the first one below.",
  "Listeye eklendi.": "Added to the list.",
  "Listeden çıkarıldı.": "Removed from the list.",
  "Liste oluştur": "Create list",

  // The list form
  "Yeni liste": "New list",
  "Liste adı": "List name",
  "Kısa bir açıklama (isteğe bağlı)": "A short description (optional)",
  "Bağlantıya sahip herkes açabilir.": "Anyone with the link can open it.",
  "Yalnızca sen görürsün.": "Only you can see it.",

  // The library and the profile
  "Listelerim": "My lists",
  "Listeleri": "Lists",
  "Henüz bir listen yok. Kitapları listelerde toplayıp bağlantıyla paylaşabilirsin.":
    "You have no lists yet. Gather books in lists and share them by link.",
  "{n} kitap": (v) => count(v.n, "book"),
  "Liste silinecek; içindeki kitaplar silinmez, yalnızca listeden çıkar.": "The list will be deleted; the books in it are not deleted, they just leave the list.",

  // A list
  "Liste bulunamadı": "List not found",
  "Bu listede henüz kitap yok": "There are no books in this list yet",
  "Bir kitabın sayfasındaki “Listeye ekle” düğmesiyle kitap ekleyebilirsin.": "Add books with the “Add to list” button on a book's page.",
  "Yukarı taşı: {title}": "Move up: {title}",
  "Aşağı taşı: {title}": "Move down: {title}",
  "Listeden çıkar: {title}": "Remove from the list: {title}",

  // Errors from the server
  "Liste adı boş olamaz.": "The list name can't be empty.",
  "Liste adı en fazla 80 karakter olabilir.": "The list name can be at most 80 characters.",
  "Liste açıklaması en fazla 400 karakter olabilir.": "The list description can be at most 400 characters.",
  "En fazla 30 liste oluşturabilirsin.": "You can have at most 30 lists.",
  "Liste bulunamadı.": "List not found.",
  "Bu kitap listede zaten var.": "This book is already in the list.",
  "Bir listeye en fazla 200 kitap eklenebilir.": "A list can hold at most 200 books.",
  "Kitap listede yok.": "That book isn't in the list.",
};
