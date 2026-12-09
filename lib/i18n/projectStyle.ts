import type { Entry } from "@/lib/translate";
import { count } from "@/lib/i18n/plural";

// Colours, icons and kinds of project folders (lib/projectStyle.ts).
export const PROJECT_STYLE_EN: Record<string, Entry> = {
  // Dialogs and buttons
  "Klasörü özelleştir": "Customise folder",
  "Belgeyi özelleştir": "Customise document",
  "Renk ve simge": "Colour and icon",
  "Klasör türü": "Folder kind",
  "Bu klasöre eklediğin yeni belgeler o türden gerçek kayıt olur (araştırma ve fikirlerde türün başlıklarıyla açılan metin).":
    "New documents you add to this folder become real entries of that kind (in research and ideas, text that opens with the kind's headings).",
  "Genel": "General",
  "Simge": "Icon",
  "Renksiz": "No colour",
  "Varsayılan simge": "Default icon",
  "Hazır klasör": "Ready-made folder",
  "Hazır klasör: karakter, yer, olay…": "Ready-made folder: character, place, event…",
  "Bir tür seç: klasör rengi ve simgesiyle gelir; içine eklediğin belgeler o türden gerçek kayıt olur (araştırma ve fikirlerde türün başlıklarıyla açılan metin).":
    "Pick a kind: the folder comes with a colour and icon, and documents you add become real entries of that kind (in research and ideas, text that opens with the kind's headings).",
  // New entries: a document that is a real record
  "Yeni kayıt": "New entry",
  "Gerçek bir kayıt oluşur: evrenine eklenir, metindeki adı vurgulanır, ilişki haritasında görünür.":
    "A real entry is made: it joins your world, its name is highlighted in the text and it shows on the relations map.",
  "Olay": "Event",
  "Olayın adı": "Event name",
  "Sil: kayıt da silinir": "Delete: the entry is deleted too",
  "Bu kaydın metni olmaz.": "An entry has no text.",
  "Yalnızca bir belge kayıt olabilir.": "Only a document can be an entry.",
  // Widgets grow in place
  "Genişlet ↓": "Expand ↓",
  "Daralt ↑": "Collapse ↑",
  "Günlük kelime hedefi": "Daily word goal",
  "Eşleşen belge yok.": "No matching document.",
  // Characters and other entries linked inside a text
  "Kayda bağla": "Link to an entry",
  "Ctrl/⌘ + tık: aç": "Ctrl/⌘ + click to open",
  "Tıkla: aç": "Click to open",
  "Bu kayıt burada açılamıyor.": "This entry can't be opened here.",
  "Geri: {title}": "Back to {title}",
  "Bağlantı haritası": "Link map",
  "Panel görünümü": "Panel view",
  "Pano": "Board",
  "Haritayı büyüt": "Enlarge the map",
  "Haritayı küçült": "Shrink the map",
  "{n} bağlantı": (v) => `${count(v.n, "link")}`,
  "Sadece bağlı olanlar": "Linked ones only",
  "Henüz belge yok.": "No documents yet.",
  "Henüz bağlantı yok. Bir belgede [[ yaz ya da bağlantı düğmesini kullan; bağlananlar burada çizilir.":
    "No links yet. Type [[ in a document or use the link button; what you link is drawn here.",
  "Bir noktaya tıkla, belge açılır. Noktanın rengi klasörünün rengidir.": "Click a dot to open that document. A dot takes its folder's colour.",
  "Klasörleri gizle": "Hide folders",
  "Klasörleri göster": "Show folders",
  "Sağa al": "Move to the right",
  "Sola al": "Move to the left",
  "Klasör paneli genişliği": "Folders panel width",
  // Colours
  "Kehribar": "Amber",
  "Yeşil": "Green",
  "Turkuaz": "Teal",
  "Mavi": "Blue",
  "Mor": "Purple",
  "Gri": "Grey",
  // Kinds
  "Yerler": "Places",
  "Olaylar": "Events",
  "Araştırma": "Research",
  "Fikirler": "Ideas",
  "Her karakter için bir sayfa: kimlik, görünüş, geçmiş": "A page for each character: identity, looks, background",
  "Şehirler, evler, ülkeler: atmosfer ve tarih": "Cities, houses, countries: atmosphere and history",
  "Hikâyede olan biten: ne, ne zaman, kimlerle": "What happens in the story: what, when, with whom",
  "Silahlar, nesneler, kalıntılar: ne işe yarar, nereden geldi": "Weapons, objects, relics: what they do, where they came from",
  "Krallıklar, loncalar, aileler: amaç, üyeler, dostlar ve düşmanlar": "Kingdoms, guilds, families: aims, members, friends and foes",
  "Canavarlar ve hayvanlar: gücü, yaşam alanı, düşürdüğü ganimet": "Monsters and beasts: their strength, habitat and the loot they drop",
  "Görevler: amaç, veren kişi, ödül ve adımlar": "Quests: the aim, who gives them, the reward and the steps",
  "Krallıklar ve devletler: yönetim, harita, halk": "Kingdoms and states: rule, map, people",
  "Halklar ve türler: yetenekleri, kültürü, tarihi": "Peoples and species: abilities, culture, history",
  "Kaleler, tapınaklar, evler: yapan, sahibi, planı": "Castles, temples, houses: builder, owner, plan",
  "Kılıçlar, yaylar, asalar: gücü ve geçmişi": "Swords, bows, staves: their power and past",
  "Kaynaklar, sistemler, kurallar: yazarken bakacağın bilgiler": "Sources, systems, rules: what you look up while writing",
  "Sonra bakmak için not düştüğün fikirler": "Ideas you jot down to come back to",
  // Headings a new text document starts with
  "Özet": "Summary",
  "Ayrıntılar": "Details",
  "Kaynaklar": "Sources",
  "Neden önemli": "Why it matters",
  "Sonraki adım": "Next step",
};
