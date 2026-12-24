"use client";

import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { pageNarrow, pageY } from "@/lib/ui";

const UPDATED = { tr: "30 Kasım 2026", en: "30 November 2026" };

const TEXT = {
  tr: {
    title: "Kullanım Şartları",
    intro:
      "Booktions'ı kullanarak aşağıdaki şartları kabul etmiş olursun. Kısa ve anlaşılır tutmaya çalıştık; bir yerde takılırsan alikaner.com üzerinden sorabilirsin.",
    sections: [
      {
        h: "Hesabın",
        p: [
          "Bir hesap açtığında doğru olduğuna inandığın bir kullanıcı adı seçmiş olursun; başkasını taklit eden ya da yanıltıcı bir ad kullanamazsın.",
          "Şifreni ve hesabını güvende tutmak senin sorumluluğundadır. Hesabından yapılan işlemlerden sen sorumlusun.",
          "Booktions şu an ücretsizdir. İleride bazı ek özellikler ücretli olabilir; mevcut ücretsiz özellikleri geriye dönük olarak ücretli yapmayı planlamıyoruz.",
        ],
      },
      {
        h: "Yazdıkların senindir",
        p: [
          "Yazdığın her şeyin telif hakkı sende kalır; Booktions'a yükleyerek bize bir mülkiyet devretmiş olmazsın.",
          "Bir yazını herkese açık yaptığında, okurların onu okumasına ve (yazı türü buna uygunsa) kendi dallarını açarak devam etmesine izin vermiş olursun. Bir dalı başka biri yazsa da, senin yazdığın asıl bölümler senin adınla kalır.",
          "Başkasının izinsiz eserini (telif hakkıyla korunan bir metni kendi yazınmış gibi) yüklemek yasaktır.",
        ],
      },
      {
        h: "Birlikte yazmak",
        p: [
          "Ortak yazar ya da beta okur eklediğinde, onlara o yazı üzerinde verdiğin izin ölçüsünde yetki tanımış olursun; bu izni istediğin an geri alabilirsin.",
          "Yazma odalarında kimse kimsenin metnini görmez; yalnızca ilerleme (kelime sayısı) paylaşılır.",
        ],
      },
      {
        h: "Beklediklerimiz",
        p: [
          "Başkasını taciz etmek, nefret söylemi, yasa dışı içerik paylaşmak ya da hesabını spam için kullanmak yasaktır.",
          "Bir içerik ya da davranış kurallara aykırıysa “Bildir” düğmesiyle bize ulaştırabilirsin; inceleriz.",
          "Kuralları ciddi ya da tekrar eden şekilde ihlal eden hesapları askıya alabilir ya da kapatabiliriz.",
        ],
      },
      {
        h: "Hizmetin kendisi",
        p: [
          "Booktions'ı elimizden geldiğince kesintisiz tutmaya çalışıyoruz, ama kesintisiz ya da hatasız olacağını garanti edemeyiz. Önemli taslakların için düzenli dışa aktarma (EPUB/Word) özelliğini kullanmanı öneririz.",
          "Hizmeti zaman zaman geliştirir, değiştirir ya da (önceden haber vererek) bazı özellikleri kaldırabiliriz.",
        ],
      },
      {
        h: "Sorumluluk sınırı",
        p: [
          "Booktions “olduğu gibi” sunulur. Yasaların izin verdiği ölçüde, hizmetin kullanımından doğabilecek dolaylı zararlardan sorumlu tutulamayız.",
        ],
      },
      {
        h: "Hesabını kapatmak",
        p: ["Hesabını istediğin an hesap ayarlarından silebilirsin. Kuralları ihlal etmen durumunda biz de hesabını kapatabiliriz."],
      },
      {
        h: "Değişiklikler ve geçerli hukuk",
        p: [
          "Bu şartları güncellediğimizde tarihi yukarıda güncelleriz. Bu şartlar Türkiye Cumhuriyeti yasalarına tabidir.",
        ],
      },
    ],
  },
  en: {
    title: "Terms of Use",
    intro:
      "Using Booktions means you agree to the following. We've tried to keep it short and plain; if anything's unclear, reach me through alikaner.com.",
    sections: [
      {
        h: "Your account",
        p: [
          "Opening an account means you've picked a username you believe is accurate; you may not impersonate someone else or use a deliberately misleading name.",
          "You're responsible for keeping your password and account secure, and for what happens through it.",
          "Booktions is free right now. Some additional features may become paid later; we don't plan to make currently-free features paid retroactively.",
        ],
      },
      {
        h: "What you write is yours",
        p: [
          "You keep the copyright to everything you write; uploading it to Booktions doesn't transfer ownership to us.",
          "Making a writing public means you're letting readers read it and, where the writing kind allows it, continue it with their own branch. Even when someone else writes a branch, the chapters you wrote yourself stay credited to you.",
          "Uploading someone else's copyrighted work as if it were your own is not allowed.",
        ],
      },
      {
        h: "Writing together",
        p: [
          "Adding a co-author or beta reader grants them exactly the access you choose on that writing, which you can revoke at any time.",
          "In writing rooms, nobody sees anyone else's text — only shared progress (word count).",
        ],
      },
      {
        h: "What we expect",
        p: [
          "Harassment, hate speech, illegal content, and using your account for spam are all against the rules.",
          "If something or someone breaks these rules, use the “Report” button and we'll look into it.",
          "We may suspend or close accounts that break the rules seriously or repeatedly.",
        ],
      },
      {
        h: "The service itself",
        p: [
          "We try to keep Booktions running smoothly, but we can't promise it'll be uninterrupted or error-free. For anything important, we recommend exporting your drafts regularly (EPUB/Word).",
          "We may improve, change, or (with notice) remove features over time.",
        ],
      },
      {
        h: "Limitation of liability",
        p: ["Booktions is provided “as is”. To the extent the law allows, we aren't liable for indirect damages arising from your use of it."],
      },
      {
        h: "Closing your account",
        p: ["You can delete your account at any time from your account settings. We may also close your account if you break these rules."],
      },
      {
        h: "Changes and governing law",
        p: ["When we update these terms, we'll update the date above. These terms are governed by the laws of the Republic of Turkey."],
      },
    ],
  },
};

export default function TermsPage() {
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
