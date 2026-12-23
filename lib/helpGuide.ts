// The site's own help guide: what the product can do, grouped under
// headings, each item explaining in a line or two how it's actually done.
// Written in Turkish once; lib/i18n/help.ts carries the English.

export type HelpItem = {
  id: string;
  title: string;
  how: string;
  // A page this topic is about; the help panel offers to take you there.
  href?: string;
};

export type HelpCategory = {
  id: string;
  title: string;
  items: HelpItem[];
};

export const HELP_CATEGORIES: HelpCategory[] = [
  {
    id: "writing",
    title: "Yazma",
    items: [
      {
        id: "new-writing",
        href: "/new",
        title: "Yeni bir yazı başlat",
        how: "Üst menüden “Yeni yazı”ya tıkla; kitap, öykü, şiir, şarkı sözü, deneme, köşe yazısı, röportaj, jurnal veya günlük türlerinden birini ve dilini seç.",
      },
      {
        id: "autosave",
        title: "Bölüm yaz, otomatik kaydet",
        how: "Yazı ekranında yazdıkça bölüm kendiliğinden kaydedilir; başlıktaki nokta anlık durumu gösterir (düzenleniyor, kaydedildi).",
      },
      {
        id: "modes",
        title: "Yazma modları",
        how: "Araç çubuğundaki modlar menüsünden Zen (sade), Arcade (puanlı, oyunlaştırılmış) ya da Editoryal (dergi tipografisi, özelleştirilebilir font) moduna geç.",
      },
      {
        id: "poem-block",
        title: "Düzyazının içine şiir yaz",
        how: "Araç çubuğundaki tüy ikonundan bir biçim seçip şiir bloğu aç ya da metni seçip “Dize”ye bas. Blokta her satır bir dize, boş satır kıtadır; hece, uyak ve uyak düzeni yalnızca bloğun içinde görünür. Art arda üç Enter bloktan çıkarır.",
      },
      {
        id: "theme",
        title: "Renk teması seç",
        how: "Üst menüdeki renk ikonuna tıkla, beğendiğin paleti seç; “booktion” teması varsayılan olup sistemin açık/koyu moduna otomatik uyar.",
      },
      {
        id: "goals",
        title: "Günlük hedef koy",
        how: "Yazı ekranındaki hedef rozetine tıkla, günlük kelime ya da okuma dakikası hedefini belirle; ilerlemen orada birikir.",
      },
      {
        id: "sprint",
        title: "Yazma sprintine katıl",
        how: "Araç çubuğundaki kum saati ikonundan süreli bir yazma sprinti başlat, süre bitene kadar yazdığın kelimeyi say.",
      },
      {
        id: "board",
        title: "Kurgu panosunda planla",
        how: "Kitabın pano sekmesinden kork tahtasına kart ekle; ortak yazarların varsa onlar da aynı panoyu görür ve düzenler.",
      },
      {
        id: "split-chapter",
        title: "Bölümü ikiye böl",
        how: "Bölüm içinde imlecin durduğu yerden makas ikonuna (“Bölümü buradan böl”) tıkla; metin orada iki bölüme ayrılır.",
      },
    ],
  },
  {
    id: "collab",
    title: "Birlikte yazma",
    items: [
      {
        id: "rooms",
        href: "/rooms",
        title: "Yazma odası aç ya da katıl",
        how: "Üst menüdeki “Oda” ikonuna tıkla; yeni bir oda kur, ya da bir kodla katıl. Bir odada en fazla 5 kişi aynı anda, sessizce birlikte yazar.",
      },
      {
        id: "random-room",
        href: "/rooms",
        title: "Rastgele bir masaya otur",
        how: "/rooms sayfasındaki “Rastgele bir masaya otur” butonu seni şifresiz ve dolu olmayan ilk odaya direkt oturtur.",
      },
      {
        id: "members",
        title: "Ortak yazar ekle",
        how: "Kitabın ayarlarından (dişli ikonu) bir ortak yazar davet et; ikiniz de aynı kitabı birlikte yazabilirsiniz.",
      },
      {
        id: "proposals",
        title: "Okur dalı öner",
        how: "Bir bölümü okurken “Dal öner”e tıkla, kendi alternatif devamını yaz; yazar onaylarsa bölüm dallanır.",
      },
      {
        id: "beta",
        title: "Beta okuyucularla paylaş",
        how: "Kitap ayarlarından bir beta bağlantısı oluştur; yayınlamadan önce seçtiğin okurlar o bağlantıyla erken okuyabilir.",
      },
    ],
  },
  {
    id: "world",
    title: "Dünya kurgusu",
    items: [
      {
        id: "entities",
        href: "/world",
        title: "Varlık oluştur",
        how: "“Evren” sayfasından ya da kitabın evren sekmesinden karakter, mekân, ülke, ırk, grup, bina, silah, eşya, yaratık veya macera görevi ekle.",
      },
      {
        id: "relations",
        href: "/world",
        title: "İlişki kur",
        how: "Bir varlığın sayfasında “İlişki ekle”ye tıkla, başka bir varlığa bağlantı (örn. “Babası”, “Eşi”) tanımla.",
      },
      {
        id: "family",
        href: "/world",
        title: "Aile ağacını gör",
        how: "Bir karakterin sayfasındaki aile ağacı, tanımladığın ilişkilerden kendiliğinden kurulur; üç kuşak yukarı ve aşağı gösterir.",
      },
      {
        id: "timeline",
        href: "/world",
        title: "Zaman çizelgesi tut",
        how: "/world/timeline sayfasında kendi olaylarını tarih sırasıyla ekle, dünyanın akışını takip et.",
      },
    ],
  },
  {
    id: "reading",
    title: "Okuma",
    items: [
      {
        id: "reading-tools",
        title: "Bionic ve isim vurgulama",
        how: "Bir bölümü okurken okuma araçlarından bionic vurgulamayı ya da karakter adlarının vurgulanmasını aç/kapat.",
      },
      {
        id: "speed-reader",
        title: "Hızlı okuma (akış modu)",
        how: "Okuma araçlarındaki akış ikonuna tıkla; kelimeler sırayla ekranın ortasında akar, böylece daha hızlı okursun.",
      },
      {
        id: "bookmark",
        title: "Yer imi bırak",
        how: "Okurken bir paragrafa tıklayıp yer imi koy; kitaba döndüğünde kaldığın yerden devam edebilirsin.",
      },
      {
        id: "quotes",
        href: "/my-quotes",
        title: "Alıntı kaydet",
        how: "Beğendiğin bir cümlenin altını çiz; alıntı kendiliğinden “Alıntılarım” sayfanda saklanır.",
      },
      {
        id: "postits",
        title: "Kendi notunu ekle",
        how: "Bir pasaja tıklayıp kısa, renkli bir not bırak; bu not yalnızca sana görünür, kimseyle paylaşılmaz.",
      },
      {
        id: "badges",
        href: "/badges",
        title: "Rozet kazan",
        how: "Düzenli yazma ve okuma alışkanlıkların “/badges” sayfasında kendiliğinden rozetlere dönüşür; bir şey istemen gerekmez.",
      },
    ],
  },
  {
    id: "discover",
    title: "Keşif ve sosyal",
    items: [
      {
        id: "discover-page",
        href: "/discover",
        title: "Herkese açık kitapları keşfet",
        how: "/discover sayfasında herkese açık kitapları gez; türe göre filtrele, ya da bir etiket ara.",
      },
      {
        id: "popular-tags",
        href: "/discover",
        title: "Popüler etikete göz at",
        how: "Keşfet sayfasındaki arama kutusunun altında, en çok kullanılan etiketler çip olarak listelenir; birine tıklamak o etikete göre filtreler.",
      },
      {
        id: "social",
        title: "Beğen, yorum yap, paylaş",
        how: "Okuduğun bir bölümün altındaki kalp, yorum ve paylaş ikonlarını kullan.",
      },
      {
        id: "follow",
        href: "/following",
        title: "Bir yazarı takip et",
        how: "Yazarın profil sayfasında “Takip et”e tıkla; yeni bölümlerinden haberdar olursun.",
      },
      {
        id: "classics",
        href: "/discover",
        title: "Klasik bir eser oku",
        how: "Kamu malı klasik eserler de keşfet sayfasında herkese açık kitaplarla birlikte yer alır; onlardan da dallanabilirsin.",
      },
    ],
  },
  {
    id: "account",
    title: "Hesap ve yönetim",
    items: [
      {
        id: "notifications",
        title: "Bildirimleri gör",
        how: "Üst menüdeki zil ikonuna tıkla; yeni beğeni, yorum ve takip bildirimlerini oradan okursun.",
      },
      {
        id: "gift-code",
        href: "/membership",
        title: "Hediye kodunu kullan",
        how: "Elinde bir Booktions Plus hediye kodu (BOOK-XXXX-XXXX) varsa Plus sayfasını aç, “Hediye kodun var mı?” kutusuna yaz ve “Kodu kullan”a bas; Plus hemen açılır, kodun süresi bitince kendiliğinden kapanır. Kodu ana sayfanın altındaki “Davet ya da hediye kodun var mı?” kutusuna da yazabilirsin. Bir kod her hesapta bir kez, kodun kullanım hakkı bitene kadar geçer; elinde Plus varsa yeni kod süreye eklenir.",
      },
      {
        id: "language",
        title: "Dili değiştir",
        how: "Üst menüdeki dil düğmesiyle Türkçe ve İngilizce arasında geçiş yap.",
      },
      {
        id: "trash",
        title: "Sildiğini geri getir",
        how: "Sildiğin bir yazı hemen yok olmaz; “/my-writing/trash” sayfasından geri getirebilirsin.",
      },
      {
        id: "export",
        title: "Dışa aktar ya da yazdır",
        how: "Kitabın ayarlarından dışa aktarma seçeneğini kullan, ya da yazdırmaya hazır görünümü aç.",
      },
      {
        id: "report",
        title: "Uygunsuz içerik bildir",
        how: "Bir yazının ya da yorumun yanındaki “⋯” menüsünden “Bildir”e tıkla; moderasyon ekibi inceler.",
      },
    ],
  },
];
