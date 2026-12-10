import type { Entry } from "@/lib/translate";

// The reading-group pages (app/groups) and what they use.
export const GROUP_PAGES: Record<string, Entry> = {
  // The list page
  "Okuma grupları": "Reading groups",
  "Gruplarım": "My groups",
  "Yazılarını bir grupla paylaş; üyeler okuyup yazım hatalarını bildirir. Bir grupta en fazla 12 kişi olur ve herkes yalnızca yayınlanmış bölümleri görür.":
    "Share your writing with a group; the members read it and point out spelling mistakes. A group has at most 12 people, and everyone sees only the published chapters.",
  "Okuma gruplarını görmek için giriş yap": "Sign in to see your reading groups",
  "Gruplar yükleniyor…": "Loading groups…",
  "Henüz bir okuma grubun yok. Aşağıdan bir grup kur ya da sana gelen daveti kabul et.":
    "You're not in a reading group yet. Start one below, or accept an invitation you've received.",
  "{n} üye": (v) => (String(v.n) === "1" ? `${v.n} member` : `${v.n} members`),
  "{n} paylaşılan yazı": (v) => (String(v.n) === "1" ? `${v.n} shared writing` : `${v.n} shared writings`),
  "Okuma grubu davetleri": "Reading group invitations",
  "@{name} seni davet etti": "@{name} invited you",

  // Starting a group
  "Yeni grup kur": "Start a new group",
  "Grubun adı": "Group name",
  "ör. Cumartesi okuma grubu": "e.g. Saturday reading group",
  "Açıklama (isteğe bağlı)": "Description (optional)",
  "Grup ne için bir araya geldi?": "What is the group for?",
  "Grubu kur": "Start the group",
  "Kuruluyor…": "Starting…",

  // A group
  "Bu grup bulunamadı": "This group wasn't found",
  "Okuma gruplarına dön": "Back to reading groups",
  "Üyeler paylaştığın yazıların yalnızca yayınlanmış bölümlerini okur; taslakların gizli kalır. Paylaşımı istediğin zaman kaldırabilirsin.":
    "Members read only the published chapters of the writings you share; your drafts stay hidden. You can stop sharing at any time.",
  "Üyeler": "Members",
  "{n} / {max} kişi": "{n} / {max} people",
  "Daveti geri çek": "Withdraw invitation",
  "Gruptan ayrıl": "Leave the group",
  "Gruptan ayrılırsan bu gruba paylaştığın yazılar da gruptan kalkar.": "If you leave, the writings you shared with this group are removed from it too.",
  "Evet, ayrıl": "Yes, leave",
  "Kullanıcı adıyla davet et": "Invite by username",
  "Davet gönderildi.": "Invitation sent.",
  "Grup dolu. Yer açmak için birini çıkar ya da bir daveti geri çek.": "The group is full. Remove someone or withdraw an invitation to make room.",
  "Paylaşılan yazılar": "Shared writings",
  "Bir yazı paylaş": "Share a writing",
  "Önce gruba en az bir kişi katılsın.": "Someone else has to join the group first.",
  "Henüz paylaşılan yazı yok.": "Nothing has been shared yet.",
  "Paylaşımı kaldır": "Stop sharing",
  "Paylaşacak başka yazın yok.": "You have no other writing to share.",
  "ör. yazım hatalarına bak": "e.g. check the spelling",
  "Not (isteğe bağlı)": "Note (optional)",
  "Grubu sil": "Delete the group",
  "Grup herkes için silinecek; paylaşımlar kalkar ama yazıların silinmez.": "The group will be deleted for everyone; sharing ends, but your writings are not deleted.",
  "Evet, grubu sil": "Yes, delete the group",

  // The writing's own settings
  "Okuma gruplarıyla paylaş": "Share with reading groups",
  "Paylaştığın grubun üyeleri bu yazının yayındaki bölümlerini (yazı gizli olsa da) okuyup yazım hatalarını bildirebilir. Taslaklarını göremez; paylaşımı istediğin zaman kaldırabilirsin.":
    "The members of a group you share with can read this writing's published chapters (even if it's private) and report spelling mistakes. They can't see your drafts, and you can stop sharing at any time.",
  "Henüz bir grubun yok.": "You don't have a group yet.",
};
