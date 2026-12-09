import type { Entry } from "@/lib/translate";

// Chapter limits, hidden branches, bulk import and the save bar's failures.
export const CHAPTERS: Record<string, Entry> = {
  // Server errors
  "Bu dalı kitabın sahibi gizledi; yeniden yayımlayamazsın.": "The book's owner hid this branch; you can't publish it again.",
  "Bu kitapta en fazla 30 dal açabilirsin.": "You can open at most 30 branches in one book.",
  "Bu bölümün altında en fazla 50 dal olabilir.": "A chapter can have at most 50 branches under it.",
  "Bu bölümün altında çok fazla dal var; önce bazılarını gizle ya da sil.": "This chapter has too many branches under it; hide or delete some first.",
  "Sadece kitabın sahibi bir dalı yeniden açabilir.": "Only the book's owner can reopen a branch.",
  "Bu yazı tek seferde dışa aktarılamayacak kadar büyük.": "This writing is too big to export in one go.",
  "İçe aktarılacak bölüm yok.": "There are no chapters to import.",
  "Bir seferde en fazla 200 bölüm içe aktarılabilir.": "At most 200 chapters can be imported at once.",
  "Bu dosya tek seferde içe aktarılamayacak kadar büyük.": "This file is too big to import in one go.",
  // Interface
  "“{chapter}” dalını yazının sahibi gizledi": "the writing's owner hid your branch “{chapter}”",
  "Gizlediğin dallar": "Branches you hid",
  "Yazarları bunları yeniden yayımlayamaz; yeniden açarsan taslak olarak geri döner.": "Their authors can't publish these again; if you reopen one, it goes back to being a draft.",
  "Başlıksız": "Untitled",
  "Bilinmeyen yazar": "Unknown writer",
  "Yeniden aç": "Reopen",
  "Dal yeniden açıldı.": "Branch reopened.",
  "Bu dosya tek seferde alınamayacak kadar büyük: en fazla 200 bölüm ve 5 milyon karakter. Daha az bölüme ayır ya da dosyayı böl.": "This file is too big to bring in at once: at most 200 chapters and 5 million characters. Split it into fewer chapters or cut the file.",
  "Metnin bu cihazda saklanıyor.": "Your text is kept on this device.",
  "Bu bölümü artık kaydedemezsin.": "You can't save this chapter any more.",
  "Bu bölüm artık yok.": "This chapter no longer exists.",
  "Çok hızlı kaydediyorsun; biraz bekleyip Ctrl+S ile kaydet.": "You're saving too fast; wait a moment and save with Ctrl+S.",
};
