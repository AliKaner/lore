import type { Entry } from "@/lib/translate";

// English for lib/helpGuide.ts — the in-app help guide's category and item
// text. Not reached by the static t() scanner (the guide renders these
// through useHelpGuide's localizeHelp, a dynamic call), so lib/i18n.test.ts
// checks this content the same way it checks KINDS and ENTITY_KINDS.
export const HELP_EN: Record<string, Entry> = {
  "Birlikte yazma": "Writing together",
  "Hediye kodunu kullan": "Use a gift code",
  "Elinde bir Booktions Plus hediye kodu (BOOK-XXXX-XXXX) varsa Plus sayfasını aç, “Hediye kodun var mı?” kutusuna yaz ve “Kodu kullan”a bas; Plus hemen açılır, kodun süresi bitince kendiliğinden kapanır. Kodu ana sayfanın altındaki “Davet ya da hediye kodun var mı?” kutusuna da yazabilirsin. Bir kod her hesapta bir kez, kodun kullanım hakkı bitene kadar geçer; elinde Plus varsa yeni kod süreye eklenir.":
    "If you have a Booktions Plus gift code (BOOK-XXXX-XXXX), open the Plus page, type it into the “Have a gift code?” box and press “Use code”; Plus opens at once and closes by itself when the code runs out. You can also type it into the “Have an invitation or gift code?” box near the bottom of the home page. A code works once per account until its uses run out; if you already have gifted Plus, a new code adds to it.",
  "Dünya kurgusu": "Worldbuilding",
  "Keşif ve sosyal": "Discover & social",
  "Hesap ve yönetim": "Account & management",
  "Üst menüden “Yeni yazı”ya tıkla; kitap, öykü, şiir, şarkı sözü, deneme, köşe yazısı, röportaj, jurnal veya günlük türlerinden birini ve dilini seç.":
    "Click “New writing” in the top menu; pick a kind — book, story, poetry, lyrics, essay, column, interview, journal or diary — and its language.",
  "Bölüm yaz, otomatik kaydet": "Write a chapter, saved automatically",
  "Yazı ekranında yazdıkça bölüm kendiliğinden kaydedilir; başlıktaki nokta anlık durumu gösterir (düzenleniyor, kaydedildi).":
    "A chapter saves itself as you type on the writing screen; the dot in the header shows its live status (editing, saved).",
  "Araç çubuğundaki modlar menüsünden Zen (sade), Arcade (puanlı, oyunlaştırılmış) ya da Editoryal (dergi tipografisi, özelleştirilebilir font) moduna geç.":
    "Switch to Zen (plain), Arcade (scored, gamified) or Editorial (magazine typography, customizable font) from the modes menu in the toolbar.",
  "Düzyazının içine şiir yaz": "Write a poem inside prose",
  "Araç çubuğundaki tüy ikonundan bir biçim seçip şiir bloğu aç ya da metni seçip “Dize”ye bas. Blokta her satır bir dize, boş satır kıtadır; hece, uyak ve uyak düzeni yalnızca bloğun içinde görünür. Art arda üç Enter bloktan çıkarır.":
    "Pick a form from the feather icon in the toolbar to open a poem block, or select text and press “Verse”. In the block each line is a verse line and an empty line is a stanza break; syllables, rhymes and the rhyme scheme show only inside the block. Three Enters in a row leave it.",
  "Renk teması seç": "Pick a colour theme",
  "Üst menüdeki renk ikonuna tıkla, beğendiğin paleti seç; “booktion” teması varsayılan olup sistemin açık/koyu moduna otomatik uyar.":
    "Click the colour icon in the toolbar and pick a palette; the default “booktion” theme follows your system's light/dark setting automatically.",
  "Günlük hedef koy": "Set a daily goal",
  "Yazı ekranındaki hedef rozetine tıkla, günlük kelime ya da okuma dakikası hedefini belirle; ilerlemen orada birikir.":
    "Click the goal badge on the writing screen and set a daily word or reading-minutes target; your progress builds up there.",
  "Yazma sprintine katıl": "Join a writing sprint",
  "Araç çubuğundaki kum saati ikonundan süreli bir yazma sprinti başlat, süre bitene kadar yazdığın kelimeyi say.":
    "Start a timed writing sprint from the hourglass icon in the toolbar, and it counts the words you write until time's up.",
  "Kurgu panosunda planla": "Plan on the story board",
  "Kitabın pano sekmesinden kork tahtasına kart ekle; ortak yazarların varsa onlar da aynı panoyu görür ve düzenler.":
    "Add cards to the corkboard from the book's board tab; any co-authors see and edit the same board.",
  "Bölümü ikiye böl": "Split a chapter in two",
  "Bölüm içinde imlecin durduğu yerden makas ikonuna (“Bölümü buradan böl”) tıkla; metin orada iki bölüme ayrılır.":
    "Click the scissors icon (“Split the chapter here”) where your cursor sits in the chapter; the text splits into two chapters there.",

  // ---------- Writing together ----------
  "Yazma odası aç ya da katıl": "Open or join a writing room",
  "Üst menüdeki “Oda” ikonuna tıkla; yeni bir oda kur, ya da bir kodla katıl. Bir odada en fazla 5 kişi aynı anda, sessizce birlikte yazar.":
    "Click the “Room” icon in the top menu; start a new room, or join one with a code. Up to 5 people write together, silently, in one room at a time.",
  "/rooms sayfasındaki “Rastgele bir masaya otur” butonu seni şifresiz ve dolu olmayan ilk odaya direkt oturtur.":
    "The “Sit at a random table” button on /rooms seats you straight in the first passwordless, not-yet-full room.",
  "Kitabın ayarlarından (dişli ikonu) bir ortak yazar davet et; ikiniz de aynı kitabı birlikte yazabilirsiniz.":
    "Invite a co-author from the book's settings (the gear icon); the two of you can then write the same book together.",
  "Okur dalı öner": "Propose a reader branch",
  "Bir bölümü okurken “Dal öner”e tıkla, kendi alternatif devamını yaz; yazar onaylarsa bölüm dallanır.":
    "While reading a chapter, click “Propose a branch” and write your own alternate continuation; the chapter branches if the author approves it.",
  "Beta okuyucularla paylaş": "Share with beta readers",
  "Kitap ayarlarından bir beta bağlantısı oluştur; yayınlamadan önce seçtiğin okurlar o bağlantıyla erken okuyabilir.":
    "Create a beta link from the book's settings; the readers you choose can read early through that link before you publish.",

  // ---------- Worldbuilding ----------
  "Varlık oluştur": "Create an entity",
  "“Evren” sayfasından ya da kitabın evren sekmesinden karakter, mekân, ülke, ırk, grup, bina, silah, eşya, yaratık veya macera görevi ekle.":
    "Add a character, place, country, race, group, building, weapon, item, creature or quest from the “World” page or the book's world tab.",
  "İlişki kur": "Build a relation",
  "Bir varlığın sayfasında “İlişki ekle”ye tıkla, başka bir varlığa bağlantı (örn. “Babası”, “Eşi”) tanımla.":
    "On an entity's page, click “Add relation” and link it to another entity (e.g. “Father”, “Spouse”).",
  "Aile ağacını gör": "See the family tree",
  "Bir karakterin sayfasındaki aile ağacı, tanımladığın ilişkilerden kendiliğinden kurulur; üç kuşak yukarı ve aşağı gösterir.":
    "A character's family tree builds itself from the relations you defined, showing three generations up and down.",
  "Zaman çizelgesi tut": "Keep a timeline",
  "/world/timeline sayfasında kendi olaylarını tarih sırasıyla ekle, dünyanın akışını takip et.":
    "Add your own events in date order on /world/timeline, and follow your world's course of events.",

  // ---------- Reading ----------
  "Bionic ve isim vurgulama": "Bionic reading and name highlighting",
  "Bir bölümü okurken okuma araçlarından bionic vurgulamayı ya da karakter adlarının vurgulanmasını aç/kapat.":
    "While reading a chapter, toggle bionic highlighting or character-name highlighting from the reading tools.",
  "Hızlı okuma (akış modu)": "Speed reading (flow mode)",
  "Okuma araçlarındaki akış ikonuna tıkla; kelimeler sırayla ekranın ortasında akar, böylece daha hızlı okursun.":
    "Click the flow icon in the reading tools; words stream one by one in the middle of the screen, so you read faster.",
  "Yer imi bırak": "Leave a bookmark",
  "Okurken bir paragrafa tıklayıp yer imi koy; kitaba döndüğünde kaldığın yerden devam edebilirsin.":
    "Click a paragraph while reading to drop a bookmark; coming back to the book picks up right where you left off.",
  "Alıntı kaydet": "Save a quote",
  "Beğendiğin bir cümlenin altını çiz; alıntı kendiliğinden “Alıntılarım” sayfanda saklanır.":
    "Underline a sentence you like; the quote is kept on your “My quotes” page automatically.",
  "Kendi notunu ekle": "Add your own note",
  "Bir pasaja tıklayıp kısa, renkli bir not bırak; bu not yalnızca sana görünür, kimseyle paylaşılmaz.":
    "Click a passage to leave a short, coloured note; it's visible only to you, never shared with anyone else.",
  "Rozet kazan": "Earn badges",
  "Düzenli yazma ve okuma alışkanlıkların “/badges” sayfasında kendiliğinden rozetlere dönüşür; bir şey istemen gerekmez.":
    "Your regular writing and reading habits turn into badges on the “/badges” page by themselves — nothing to request.",

  // ---------- Discover & social ----------
  "Herkese açık kitapları keşfet": "Discover public books",
  "/discover sayfasında herkese açık kitapları gez; türe göre filtrele, ya da bir etiket ara.":
    "Browse public books on /discover; filter by kind, or search for a tag.",
  "Popüler etikete göz at": "Browse a popular tag",
  "Keşfet sayfasındaki arama kutusunun altında, en çok kullanılan etiketler çip olarak listelenir; birine tıklamak o etikete göre filtreler.":
    "Below the search box on the discover page, the most-used tags are listed as chips; clicking one filters by that tag.",
  "Beğen, yorum yap, paylaş": "Like, comment, share",
  "Okuduğun bir bölümün altındaki kalp, yorum ve paylaş ikonlarını kullan.":
    "Use the heart, comment and share icons under a chapter you're reading.",
  "Bir yazarı takip et": "Follow a writer",
  "Yazarın profil sayfasında “Takip et”e tıkla; yeni bölümlerinden haberdar olursun.":
    "Click “Follow” on the writer's profile page; you'll hear about their new chapters.",
  "Klasik bir eser oku": "Read a classic",
  "Kamu malı klasik eserler de keşfet sayfasında herkese açık kitaplarla birlikte yer alır; onlardan da dallanabilirsin.":
    "Public-domain classics sit alongside public books on the discover page too; you can branch from them as well.",

  // ---------- Account & management ----------
  "Bildirimleri gör": "Check notifications",
  "Üst menüdeki zil ikonuna tıkla; yeni beğeni, yorum ve takip bildirimlerini oradan okursun.":
    "Click the bell icon in the top menu; new likes, comments and follows show up there.",
  "Dili değiştir": "Change the language",
  "Üst menüdeki dil düğmesiyle Türkçe ve İngilizce arasında geçiş yap.":
    "Switch between Turkish and English with the language button in the top menu.",
  "Sildiğini geri getir": "Bring back what you deleted",
  "Sildiğin bir yazı hemen yok olmaz; “/my-writing/trash” sayfasından geri getirebilirsin.":
    "A writing you delete doesn't vanish right away; bring it back from the “/my-writing/trash” page.",
  "Dışa aktar ya da yazdır": "Export or print",
  "Kitabın ayarlarından dışa aktarma seçeneğini kullan, ya da yazdırmaya hazır görünümü aç.":
    "Use the export option in the book's settings, or open the print-ready view.",
  "Uygunsuz içerik bildir": "Report inappropriate content",
  "Bir yazının ya da yorumun yanındaki “⋯” menüsünden “Bildir”e tıkla; moderasyon ekibi inceler.":
    "Click “Report” in the “⋯” menu next to a writing or a comment; the moderation team reviews it.",
  // ---------- Help panel ----------
  "Merhaba! Neye bakalım?": "Hi! What shall we look at?",
  "Hızlı geçiş": "Quick links",
  "Şuraya git": "Take me there",
};
