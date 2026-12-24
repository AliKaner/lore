"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { pageNarrow, pageY } from "@/lib/ui";

const UPDATED = { tr: "10 Aralık 2026", en: "10 December 2026" };

const TEXT = {
  tr: {
    title: "Gizlilik Politikası",
    intro:
      "Booktions, yazdıklarını ve bilgilerini olabildiğince azıyla, olabildiğince şeffaf şekilde saklar. Bu sayfa ne topladığımızı, neden topladığımızı ve nasıl kullandığımızı anlatır.",
    sections: [
      {
        h: "Hesabın",
        p: [
          "Booktions'a katılmak için yalnızca bir kullanıcı adı ve şifre istenir; e-posta adresi isteğe bağlıdır ve yalnızca şifre kurtarma için kullanılır (aşağıdaki “Kurtarma e-postası” bölümüne bak). Şifren düz metin olarak hiçbir yerde saklanmaz; kimlik doğrulama altyapımız (Convex Auth) onu tek yönlü olarak hashler.",
          "İstersen profiline bir biyografi, profil fotoğrafı ve bir arka plan görseli ekleyebilirsin; bunlar yalnızca sen ekleyip kaldırana kadar durur.",
        ],
      },
      {
        h: "Kurtarma e-postası (isteğe bağlı)",
        p: [
          "Hesap > Kurtarma e-postası bölümünden bir kurtarma e-postası ekleyebilirsin. Tamamen isteğe bağlıdır; Booktions'u kullanmak için hiçbir zaman gerekmez. Eklersen normalleştirilmiş adresi ve doğruladığın zamanı saklarız. Tek kullanımlık doğrulama kodları ve kurtarma kodların yalnızca hash olarak tutulur, okunabilir hâlde asla saklanmaz. Adresi başka hiçbir şey için kullanmayız: reklam yok, bülten yok, takip yok.",
          "Adresi yalnızca şifre sıfırlama bağlantılarını ve kurtarma e-postan, şifren ya da kurtarma kodların değiştiğinde güvenlik bildirimlerini göndermek için kullanırız. E-postalar, e-posta sağlayıcısı Resend üzerinden gönderilir; yani adres ve ileti Resend'e ulaşır.",
          "Silmek için Hesap > Kurtarma e-postası bölümünden kaldırabilir ya da hesabını silebilirsin; her şey birlikte gider.",
        ],
      },
      {
        h: "Yazdıkların",
        p: [
          "Yazdığın her kitap, bölüm ve dünya kaydı (karakter, yer, olay…) sunucularımızda saklanır. Bir yazıyı “gizli” tuttuğun sürece onu yalnızca sen (ve eklediğin ortak yazarlar ya da beta okurlar) görür; “bağlantıyla açık” yaptığında bağlantısını bilen herkes okuyabilir.",
          "Yüklediğin kapak ve dünya görselleri de aynı şekilde saklanır ve yalnızca o yazıyı görebilenlere gösterilir.",
          "Bir yazıyı sildiğinde önce 30 gün çöp kutusunda bekler (bu sürede geri alabilirsin), sonra kalıcı olarak silinir.",
        ],
      },
      {
        h: "Birlikte yazma ve okuma",
        p: [
          "Ortak yazar ya da beta okur eklediğin kişiler, eklediğin yazıyı görür ve (izin verdiğin ölçüde) bölüm yazabilir ya da not bırakabilir.",
          "“Birlikte yazma odaları”nda, odadaki diğer kişiler yalnızca o an kaç kelime yazdığını görür; yazdığın metnin kendisini hiçbir zaman görmezler.",
          "Ayracın, altını çizdiğin satırlar (“Alıntılarım”) ve postitlerin tamamen sana özeldir; başka hiç kimse görmez.",
        ],
      },
      {
        h: "Herkese açık profilin",
        p: [
          "Herkese açık (gizli olmayan) yazıların, kullanıcı adın, rozetlerin ve seviyende, beğeni/yorum/takip gibi etkileşimlerin, giriş yapmış ya da yapmamış herkese görünür olabilir.",
        ],
      },
      {
        h: "Çerezler ve cihazında saklananlar",
        p: [
          "Üçüncü taraf reklam ya da takip çerezi kullanmıyoruz; Google Analytics, Meta Pixel gibi hiçbir izleme aracı yok.",
          "Kullandığımız tek çerezler: oturumunu açık tutan kimlik doğrulama çerezi ve dil tercihini hatırlayan bir çerez.",
          "Tarayıcının yerel depolamasında (localStorage) tema tercihin, pano ve raf görünümü gibi arayüz tercihlerin ve bağlantın koptuğunda kaybolmasın diye taslağının bir kopyası tutulur; bunlar cihazından çıkmaz.",
        ],
      },
      {
        h: "Verilerini nerede tutuyoruz",
        p: [
          "Verilerin, barındırma sağlayıcımız Convex'in Avrupa (eu-west) sunucularında tutulur.",
        ],
      },
      {
        h: "Haklarin",
        p: [
          "Hesap ayarlarından verilerini istediğin an indirebilir, düzenleyebilir ya da hesabını tamamen silebilirsin. Hesabını sildiğinde kişisel bilgilerin kaldırılır; başkalarının senin bölümünden devam ettiği dallar, yazarı “silinmiş hesap” olarak kalmaya devam eder.",
        ],
      },
      {
        h: "Değişiklikler",
        p: [
          "Bu politikayı değiştirirsek, güncellenme tarihini yukarıda güncelleriz. Önemli bir değişiklik olursa seni ayrıca bilgilendiririz.",
        ],
      },
      {
        h: "Bize ulaş",
        p: ["Sorularını alikaner.com üzerinden bana ulaştırabilirsin."],
      },
    ],
  },
  en: {
    title: "Privacy Policy",
    intro:
      "Booktions keeps as little about you as it can, and as openly as it can. This page explains what we collect, why, and how we use it.",
    sections: [
      {
        h: "Your account",
        p: [
          "Joining Booktions only asks for a username and a password; an email address is optional and only ever used for password recovery (see “Optional recovery email” below). Your password is never stored as plain text anywhere; our authentication layer (Convex Auth) hashes it one-way.",
          "You can optionally add a bio, a profile picture and a background image to your profile; these stay until you remove them yourself.",
        ],
      },
      {
        h: "Optional recovery email",
        p: [
          "You can add a recovery email in Account > Recovery email. It is entirely optional and never required to use Booktions. If you add one, we store the normalized address and the time you verified it. The one-time verification codes and your recovery codes are kept only as hashes, never in readable form. We don't use the address for anything else: no marketing, no newsletters, no tracking.",
          "We use it only to send password-reset links, and security notices when your recovery email, password or recovery codes change. Mail is sent through the email provider Resend, which therefore receives the address and the message.",
          "To delete it, remove it in Account > Recovery email, or delete your account, and everything goes with it.",
        ],
      },
      {
        h: "What you write",
        p: [
          "Every book, chapter and world entry (character, place, event…) you write is stored on our servers. As long as a writing stays “private”, only you (and any co-authors or beta readers you add) can see it; once you make it “open by link”, anyone with the link can read it.",
          "Covers and world images you upload are stored the same way, and shown only to whoever can already see that writing.",
          "Deleting a writing moves it to trash for 30 days (you can still restore it), after which it's permanently removed.",
        ],
      },
      {
        h: "Writing and reading together",
        p: [
          "People you add as co-authors or beta readers can see the writing you added them to, and — to the extent you allow — write chapters or leave notes on it.",
          "In “write-together rooms”, the other people in the room only ever see how many words you've written that session; they never see the words themselves.",
          "Your bookmark, the lines you've underlined (“My quotes”) and your post-its are private to you; nobody else sees them.",
        ],
      },
      {
        h: "Your public profile",
        p: [
          "Your public (non-private) writings, username, badges and level, and interactions like likes, comments and follows, may be visible to anyone, signed in or not.",
        ],
      },
      {
        h: "Cookies and what stays on your device",
        p: [
          "We don't use third-party advertising or tracking cookies; there's no Google Analytics, Meta Pixel or similar tracker.",
          "The only cookies we set are the authentication cookie that keeps you signed in, and one that remembers your language choice.",
          "Your browser's local storage keeps your theme choice, interface preferences like board and shelf view, and a local copy of your draft so it survives a dropped connection; none of this leaves your device.",
        ],
      },
      {
        h: "Where your data lives",
        p: ["Your data is stored with our hosting provider, Convex, on servers in the EU (eu-west)."],
      },
      {
        h: "Your rights",
        p: [
          "From your account settings you can export, edit, or permanently delete your data at any time. Deleting your account removes your personal information; branches others wrote from your chapters keep existing, with the author shown as a deleted account.",
        ],
      },
      {
        h: "Changes",
        p: ["If we change this policy, we'll update the date above, and let you know directly for anything significant."],
      },
      {
        h: "Reach us",
        p: ["You can reach me through alikaner.com with any questions."],
      },
    ],
  },
};

export default function PrivacyPage() {
  const { locale } = useI18n();
  // Written out in Turkish and English; readers of other languages get the English.
  const text = TEXT[locale === "tr" ? "tr" : "en"];
  return (
    <main className={`${pageNarrow} ${pageY}`}>
      <Link href="/" className="link-draw inline-block text-sm text-muted transition-colors hover:text-foreground">
        ← Booktions
      </Link>
      <h1 className="mt-6 font-display text-4xl tracking-tight">{text.title}</h1>
      <p className="mt-2 text-xs text-muted">{locale === "tr" ? `Son güncelleme: ${UPDATED.tr}` : `Last updated: ${UPDATED.en}`}</p>
      <p className="mt-6 text-[15px] leading-relaxed text-muted">{text.intro}</p>
      <div className="mt-10 flex flex-col gap-10">
        {text.sections.map((section) => (
          <section key={section.h}>
            <h2 className="font-display text-xl">{section.h}</h2>
            <div className="mt-3 flex flex-col gap-3">
              {section.p.map((paragraph, i) => (
                <p key={i} className="text-[15px] leading-relaxed">
                  {paragraph}
                </p>
              ))}
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
