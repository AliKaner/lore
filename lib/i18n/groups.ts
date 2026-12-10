import type { Entry } from "@/lib/translate";

// Reading groups and spelling suggestions: what the backend throws at the
// user (convex/groups.ts, convex/typos.ts) and what the bell says about them.
export const GROUPS: Record<string, Entry> = {
  // Groups
  "Grubun adını yaz.": "Write a name for the group.",
  "Grup adı en fazla 60 karakter olabilir.": "A group's name can be at most 60 characters.",
  "Açıklama en fazla 300 karakter olabilir.": "The description can be at most 300 characters.",
  "En fazla 10 grup kurabilirsin.": "You can run at most 10 groups.",
  "En fazla 20 grupta olabilirsin.": "You can be in at most 20 groups.",
  "Çok fazla grup kurdun, daha sonra tekrar dene.": "You've started a lot of groups; try again later.",
  "Grup bulunamadı.": "Group not found.",
  "Grubu yalnızca sahibi siler.": "Only the group's owner can delete it.",
  "Üyeleri yalnızca grubun sahibi davet eder.": "Only the group's owner invites members.",
  "Üyeleri yalnızca grubun sahibi çıkarır.": "Only the group's owner removes members.",
  "Çok fazla davet gönderdin, birazdan tekrar dene.": "You've sent a lot of invitations; try again in a moment.",
  "Sen zaten bu grubun sahibisin.": "You already own this group.",
  "Bir grupta en fazla 12 kişi olabilir.": "A group can have at most 12 people.",
  "Grubun sahibi gruptan ayrılamaz; grubu silebilirsin.": "The group's owner can't leave it; you can delete the group instead.",
  "Yazı paylaşmak için grubun üyesi olmalısın.": "You need to be a member of the group to share a writing.",
  "Yalnızca kendi yazını paylaşabilirsin.": "You can only share your own writing.",
  "Paylaşım notu en fazla 200 karakter olabilir.": "The note on a shared writing can be at most 200 characters.",
  "Çok fazla yazı paylaştın, birazdan tekrar dene.": "You've shared a lot of writings; try again in a moment.",
  "Yazı paylaşmak için grupta en az iki kişi olmalı.": "A group needs at least two people before a writing can be shared.",
  "Bir grupta en fazla 60 yazı paylaşılabilir.": "A group can have at most 60 shared writings.",
  "Paylaşımı yalnızca yazının sahibi ya da grubun sahibi kaldırır.": "Only the writing's owner or the group's owner can stop sharing it.",
  // Spelling suggestions
  "Bu bölüme öneri bırakamazsın.": "You can't leave a suggestion on this chapter.",
  "Doğru yazımı yaz.": "Write the correct spelling.",
  "Öneri en fazla 400 karakter olabilir.": "A suggestion can be at most 400 characters.",
  "Öneri seçilen metinle aynı.": "The suggestion is the same as the selected text.",
  "Bu yazıda yanıt bekleyen çok fazla önerin var.": "You have a lot of suggestions on this writing waiting for an answer.",
  "Çok fazla öneri bıraktın, birazdan tekrar dene.": "You've left a lot of suggestions; try again in a moment.",
  "Bu öneri bulunamadı.": "This suggestion wasn't found.",
  "Önerileri yalnızca yazarlar yanıtlar.": "Only the writers answer suggestions.",
  "Bu öneri zaten yanıtlandı.": "This suggestion has already been answered.",
  "Bu bölümün metnini yalnızca yazarı değiştirebilir.": "Only the chapter's author can change its text.",
  "Önerinin yeri metinde artık bulunamadı; metin değişmiş olabilir.": "The suggestion's place can't be found in the text any more; it may have changed.",
  "Bu öneri metinde birden fazla yerde geçiyor; elle düzelt.": "This text appears in more than one place; fix it by hand.",
  // The bell
  "seni “{group}” okuma grubuna davet etti": "invited you to the reading group “{group}”",
  "“{group}” okuma grubuna katıldı": "joined the reading group “{group}”",
  "“{group}” grubuyla “{book}” yazısını paylaştı": "shared “{book}” with “{group}”",
};
