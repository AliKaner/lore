import { oneLine, renderLayout } from "./emailLayout";

// The e-mails Booktions sends, as pure functions: a template name, a language
// and some values in; a subject, a plain-text body and an HTML body out. The
// look is lib/emailLayout.ts, shared by every mail; here are the words, in a
// typed dictionary per language (a template missing from one language does not
// compile, and lib/emailTemplates.test.ts checks that both say the same
// things with the same {placeholders}).
//
// Every value is escaped in the HTML body and stripped of line breaks in the
// plain-text one. A link must be an http(s) address.

export type EmailLocale = "tr" | "en";

export const EMAIL_TEMPLATES = [
  "verify-email",
  "password-reset",
  "password-changed",
  "email-changed",
  "recovery-codes-regenerated",
  "email-in-use",
] as const;
export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

export type EmailVars = Record<string, string>;

export type RenderedEmail = { subject: string; text: string; html: string };

export type RenderOptions = {
  // The site's origin (SITE_URL): where the logo and the footer link point.
  siteUrl?: string | null;
  // A support address for the footer (EMAIL_SUPPORT), if there is one.
  supportEmail?: string | null;
};

// The language of a mail: the first of these that is a language Booktions
// writes mail in. The caller lists them from most to least specific: what was
// asked for, the language the account holder chose, the language of the person
// who asked, then Turkish.
export function resolveLocale(...candidates: (string | null | undefined)[]): EmailLocale {
  for (const candidate of candidates) if (candidate === "tr" || candidate === "en") return candidate;
  return "tr";
}

// What a template says. `{name}` is replaced by the variable of that name.
type Copy = {
  subject: string;
  preheader: string;
  title: string;
  paragraphs: string[];
  button?: string;
};

// The same mail is worded differently when the address was removed rather than replaced.
type CopyKey = EmailTemplate | "email-removed";

type Dictionary = {
  common: {
    hello: string;
    helloAnonymous: string;
    linkHint: string;
    reason: string;
    ignore: string;
    ignoreWarning: string;
    site: string;
    support: string;
  };
  templates: Record<CopyKey, Copy>;
};

export const DICTIONARY: Record<EmailLocale, Dictionary> = {
  tr: {
    common: {
      hello: "Merhaba {name},",
      helloAnonymous: "Merhaba,",
      linkHint: "Düğme çalışmazsa bu bağlantıyı tarayıcına yapıştır:",
      reason: "Bu e-postayı Booktions hesabındaki kurtarma bilgileri nedeniyle aldın. Yanıtlamana gerek yok.",
      ignore: "Bunu sen yapmadıysan bu e-postayı yok sayabilirsin; hesabında hiçbir şey değişmedi.",
      ignoreWarning: "Bunu sen yapmadıysan hesabına başkası girmiş olabilir: hemen şifreni değiştir ve kurtarma bilgilerini kontrol et.",
      site: "Site",
      support: "Destek",
    },
    templates: {
      "verify-email": {
        subject: "Booktions: kurtarma e-postanı doğrula",
        preheader: "Hesap sayfandaki kutuya yapıştıracağın doğrulama kodu.",
        title: "Kurtarma e-postanı doğrula",
        paragraphs: [
          "Bu adresi Booktions hesabına kurtarma e-postası olarak eklemek istedin. Doğrulamak için hesap sayfandaki kutuya şu kodu yapıştır:",
          "Kod {minutes} dakika geçerli ve yalnızca bir kez kullanılabilir. Doğrulayana kadar bu adres şifre sıfırlamak için kullanılamaz.",
        ],
      },
      "password-reset": {
        subject: "Booktions: şifreni sıfırla",
        preheader: "Yeni bir şifre seçmek için bağlantı; {minutes} dakika geçerli.",
        title: "Şifreni sıfırla",
        paragraphs: [
          "Hesabın için şifre sıfırlama isteği aldık. Yeni bir şifre seçmek için aşağıdaki düğmeyi kullan.",
          "Bağlantı {minutes} dakika geçerli ve yalnızca bir kez kullanılabilir. Şifre değişince hesabındaki bütün oturumlar kapanır.",
        ],
        button: "Yeni şifre seç",
      },
      "password-changed": {
        subject: "Booktions: şifren değişti",
        preheader: "Hesabının şifresi değişti ve bütün oturumların kapatıldı.",
        title: "Şifren değişti",
        paragraphs: ["Hesabının şifresi az önce değişti ve bütün oturumların kapatıldı."],
      },
      "email-changed": {
        subject: "Booktions: kurtarma e-postan değişti",
        preheader: "Bu adres artık hesabının kurtarma e-postası değil.",
        title: "Kurtarma e-postan değişti",
        paragraphs: [
          "Bu adres, Booktions hesabının kurtarma e-postası olmaktan çıkarıldı; yerine {newEmail} geçti. Artık bu adrese şifre sıfırlama bağlantısı gönderilmeyecek.",
        ],
      },
      "email-removed": {
        subject: "Booktions: kurtarma e-postan kaldırıldı",
        preheader: "Bu adres artık hesabının kurtarma e-postası değil.",
        title: "Kurtarma e-postan kaldırıldı",
        paragraphs: [
          "Bu adres, Booktions hesabının kurtarma e-postası olmaktan çıkarıldı. Artık bu adrese şifre sıfırlama bağlantısı gönderilmeyecek.",
        ],
      },
      "recovery-codes-regenerated": {
        subject: "Booktions: yeni kurtarma kodların hazır",
        preheader: "Eski kurtarma kodların artık çalışmıyor.",
        title: "Yeni kurtarma kodların hazır",
        paragraphs: ["Hesabın için yeni kurtarma kodları oluşturuldu. Eski kodların hiçbiri artık çalışmıyor."],
      },
      "email-in-use": {
        subject: "Booktions: bu adres zaten kayıtlı",
        preheader: "Biri bu adresi başka bir hesaba eklemeye çalıştı.",
        title: "Bu adres zaten kayıtlı",
        paragraphs: [
          "Biri bu adresi bir Booktions hesabına kurtarma e-postası olarak eklemeye çalıştı. Bu adres zaten bir hesaba bağlı olduğu için hiçbir şey değişmedi.",
        ],
      },
    },
  },
  en: {
    common: {
      hello: "Hello {name},",
      helloAnonymous: "Hello,",
      linkHint: "If the button doesn't work, paste this link into your browser:",
      reason: "You are receiving this e-mail because of the recovery details on your Booktions account. There is no need to reply.",
      ignore: "If this wasn't you, you can ignore this e-mail; nothing on your account has changed.",
      ignoreWarning:
        "If this wasn't you, someone else may have access to your account: change your password right away and check your recovery details.",
      site: "Site",
      support: "Support",
    },
    templates: {
      "verify-email": {
        subject: "Booktions: verify your recovery e-mail",
        preheader: "The verification code to paste into the box on your account page.",
        title: "Verify your recovery e-mail",
        paragraphs: [
          "You asked to add this address as the recovery e-mail of your Booktions account. To verify it, paste this code into the box on your account page:",
          "The code is valid for {minutes} minutes and can be used once. Until it is verified, this address can't be used to reset a password.",
        ],
      },
      "password-reset": {
        subject: "Booktions: reset your password",
        preheader: "A link to choose a new password; valid for {minutes} minutes.",
        title: "Reset your password",
        paragraphs: [
          "We received a request to reset the password of your account. Use the button below to choose a new one.",
          "The link is valid for {minutes} minutes and can be used once. When the password changes, every session on your account is signed out.",
        ],
        button: "Choose a new password",
      },
      "password-changed": {
        subject: "Booktions: your password was changed",
        preheader: "Your password changed and every session was signed out.",
        title: "Your password was changed",
        paragraphs: ["The password of your account was just changed, and every session was signed out."],
      },
      "email-changed": {
        subject: "Booktions: your recovery e-mail changed",
        preheader: "This address is no longer the recovery e-mail of your account.",
        title: "Your recovery e-mail changed",
        paragraphs: [
          "This address was replaced as the recovery e-mail of your Booktions account by {newEmail}. Password reset links will no longer be sent here.",
        ],
      },
      "email-removed": {
        subject: "Booktions: your recovery e-mail was removed",
        preheader: "This address is no longer the recovery e-mail of your account.",
        title: "Your recovery e-mail was removed",
        paragraphs: [
          "This address was removed as the recovery e-mail of your Booktions account. Password reset links will no longer be sent here.",
        ],
      },
      "recovery-codes-regenerated": {
        subject: "Booktions: your recovery codes were regenerated",
        preheader: "None of your old recovery codes work any more.",
        title: "New recovery codes",
        paragraphs: ["New recovery codes were generated for your account. None of the old codes work any more."],
      },
      "email-in-use": {
        subject: "Booktions: this address is already in use",
        preheader: "Someone tried to add this address to another account.",
        title: "This address is already in use",
        paragraphs: [
          "Someone tried to add this address as the recovery e-mail of a Booktions account. The address is already linked to an account, so nothing changed.",
        ],
      },
    },
  },
};

// A template says which variables it needs; a missing one is a bug in the
// caller, not something to paper over with a blank in a security mail.
const REQUIRED: Record<EmailTemplate, string[]> = {
  "verify-email": ["code", "minutes"],
  "password-reset": ["link", "minutes"],
  "password-changed": [],
  "email-changed": [],
  "recovery-codes-regenerated": [],
  "email-in-use": [],
};

// Mails that tell of a change somebody may not have made: their "ignore" line
// says what to do if it was not them.
const WARNING: Record<EmailTemplate, boolean> = {
  "verify-email": false,
  "password-reset": false,
  "password-changed": true,
  "email-changed": true,
  "recovery-codes-regenerated": true,
  "email-in-use": false,
};

function fill(text: string, vars: EmailVars): string {
  return text.replace(/\{(\w+)\}/gu, (match, key: string) => (Object.hasOwn(vars, key) ? oneLine(vars[key]) : match));
}

export function renderEmail(template: EmailTemplate, locale: EmailLocale, vars: EmailVars, options: RenderOptions = {}): RenderedEmail {
  for (const name of REQUIRED[template]) {
    if (!Object.hasOwn(vars, name) || vars[name].trim() === "") throw new Error(`E-mail template ${template} needs ${name}.`);
  }
  const words = DICTIONARY[locale];
  const key: CopyKey = template === "email-changed" && (vars.newEmail === undefined || vars.newEmail.trim() === "") ? "email-removed" : template;
  const copy = words.templates[key];
  const username = Object.hasOwn(vars, "username") ? oneLine(vars.username) : "";
  const subject = oneLine(fill(copy.subject, vars));

  const { html, text } = renderLayout({
    lang: locale,
    siteUrl: options.siteUrl ?? null,
    supportEmail: options.supportEmail ?? null,
    subject,
    preheader: fill(copy.preheader, vars),
    title: copy.title,
    greeting: username === "" ? words.common.helloAnonymous : fill(words.common.hello, { name: username }),
    paragraphs: copy.paragraphs.map((line) => fill(line, vars)),
    ...(template === "verify-email" ? { code: vars.code } : {}),
    ...(copy.button === undefined ? {} : { button: { label: copy.button, href: vars.link } }),
    linkHint: words.common.linkHint,
    footer: {
      reason: words.common.reason,
      ignore: WARNING[template] ? words.common.ignoreWarning : words.common.ignore,
      site: words.common.site,
      support: words.common.support,
    },
  });
  return { subject, text, html };
}
