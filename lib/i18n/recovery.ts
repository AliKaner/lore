import type { Entry } from "@/lib/translate";

// Password recovery: the sign-in link, the forgot / reset pages and the two
// account sections (recovery e-mail, recovery codes), plus the error messages
// of lib/authErrors.ts that only these flows raise.
export const RECOVERY: Record<string, Entry> = {
  // Sign-in and the forgot-password page
  "Şifreni mi unuttun?": "Forgot your password?",
  "Şifremi unuttum": "I forgot my password",
  "Kullanıcı adını ya da kurtarma e-postanı yaz; hesabında doğrulanmış bir kurtarma e-postası varsa sana şifreni sıfırlayacağın bir bağlantı göndeririz.":
    "Type your username or your recovery email; if your account has a verified recovery email, we'll send you a link to reset your password.",
  "Hesabını açtıktan sonra oluşturduğun kurtarma kodlarından birini kullan. Her kod yalnızca bir kez işe yarar.":
    "Use one of the recovery codes you made after opening your account. Each code works only once.",
  "Kullanıcı adın ya da e-posta adresin": "Your username or email address",
  "Kullanıcı adını ya da e-posta adresini yaz.": "Type your username or email address.",
  "Kullanıcı adını, kurtarma kodunu ve yeni şifreni yaz.": "Type your username, your recovery code and a new password.",
  "Kullanıcı adı ya da kurtarma kodu geçersiz.": "The username or the recovery code is not valid.",
  "Kurtarma kodu": "Recovery code",
  "Sıfırlama bağlantısı gönder": "Send reset link",
  "Sıfırlanıyor…": "Resetting…",
  "Şifreyi sıfırla": "Reset password",
  "Kurtarma kodum var": "I have a recovery code",
  "Bunun yerine e-posta ile bağlantı iste": "Ask for a link by email instead",
  "Girişe dön": "Back to sign in",
  "Hesabın doğrulanmış bir kurtarma e-postası varsa, şifre sıfırlama bağlantısını gönderdik. Birkaç dakika içinde gelen kutunu (ve spam klasörünü) kontrol et.":
    "If your account has a verified recovery email, we've sent the password reset link. Check your inbox (and your spam folder) in a few minutes.",

  // The reset page
  "Yeni şifre seç": "Choose a new password",
  "Yeni şifre (tekrar)": "New password (again)",
  "Yeni şifreni yaz.": "Type your new password.",
  "İki şifre aynı değil.": "The two passwords don't match.",
  "Bağlantı geçersiz": "Link not valid",
  "Bu sayfa, e-postadaki şifre sıfırlama bağlantısıyla açılır. Yeni bir bağlantı iste.":
    "This page opens from the password reset link in the email. Ask for a new link.",
  "Yeni bağlantı iste": "Ask for a new link",
  "Şifren değişti. Bütün oturumların kapatıldı, yeni şifrenle giriş yap.": "Your password has changed. All your sessions were signed out; sign in with your new password.",

  // Error messages (lib/authErrors.ts)
  "Bu bağlantı geçersiz ya da süresi dolmuş. Yeni bir tane iste.": "This link is not valid or has expired. Ask for a new one.",
  "Kod geçersiz ya da süresi dolmuş.": "The code is not valid or has expired.",
  "Bu e-posta adresi geçerli görünmüyor.": "This email address doesn't look valid.",
  "Bu adres zaten kurtarma e-postan.": "This address is already your recovery email.",
  "Bu e-posta adresi kullanılamıyor. Başka bir adres dene.": "This email address can't be used. Try another one.",
  "E-posta şu an gönderilemedi. Biraz sonra tekrar dene.": "The email couldn't be sent right now. Try again in a little while.",

  // Account: recovery e-mail
  "Kurtarma e-postası": "Recovery email",
  "Kurtarma e-postası bu sunucuda şu an kapalı.": "Recovery email is switched off on this server for now.",
  "Tamamen isteğe bağlı. E-posta adresin yalnızca unuttuğun şifreni sıfırlamak için kullanılır; doğrulanmamış bir adres hiçbir zaman kullanılmaz. Adresi değiştirirsek eskisine haber veririz.":
    "Entirely optional. Your email address is used only to reset a password you've forgotten; an unverified address is never used. If the address changes, we tell the old one.",
  "Doğrulanmış kurtarma e-postan:": "Your verified recovery email:",
  "Henüz bir kurtarma e-postası eklemedin.": "You haven't added a recovery email yet.",
  "E-posta adresi ekle": "Add an email address",
  "E-posta adresi": "Email address",
  "E-posta adresini ve şu anki şifreni yaz.": "Type the email address and your current password.",
  "Kod gönder": "Send code",
  "Yeni kod gönder": "Send a new code",
  "Kod gelmedi mi? Yeniden gönder": "No code yet? Send it again",
  "Adresi değiştir": "Change address",
  "Adres kullanılabiliyorsa bir kod gönderdik. Gelen kutunu (ve spam klasörünü) kontrol et, sonra kodu aşağıya yaz.":
    "If the address can be used, we sent a code. Check your inbox (and your spam folder), then type the code below.",
  "Kodu gir": "Enter the code",
  "{email} adresine bir kod gönderdik (adres kullanılabiliyorsa). Kodun süresi yaklaşık {n} dakika içinde doluyor.": (v) =>
    String(v.n) === "1"
      ? `We sent a code to ${v.email} (if the address can be used). The code expires in about ${v.n} minute.`
      : `We sent a code to ${v.email} (if the address can be used). The code expires in about ${v.n} minutes.`,
  "Doğrulama kodu": "Verification code",
  "E-postandaki kodu yaz.": "Type the code from the email.",
  "Doğrula": "Verify",
  "Doğrulanıyor…": "Verifying…",
  "Kurtarma e-postan doğrulandı.": "Your recovery email is verified.",
  "Kurtarma e-postasını kaldır": "Remove recovery email",
  "Kaldırırsan, şifreni unutursan e-postayla sıfırlayamazsın. Onaylamak için şu anki şifreni yaz.":
    "If you remove it, you can't reset a forgotten password by email. Type your current password to confirm.",
  "Şu anki şifreni yaz.": "Type your current password.",
  "Evet, kaldır": "Yes, remove",
  "Kaldırılıyor…": "Removing…",
  "Kurtarma e-postası kaldırıldı.": "Recovery email removed.",

  // Account: recovery codes
  "Kurtarma kodları": "Recovery codes",
  "Kurtarma kodları bu sunucuda şu an kapalı.": "Recovery codes are switched off on this server for now.",
  "Kurtarma kodları, e-postan olmadan da şifreni sıfırlamanı sağlar. Sekiz tane verilir; her biri yalnızca bir kez işe yarar. Güvenli bir yerde sakla.":
    "Recovery codes let you reset your password even without an email. You get eight; each works only once. Keep them somewhere safe.",
  "{n} kod kaldı": (v) => (String(v.n) === "1" ? `${v.n} code left` : `${v.n} codes left`),
  "Kodları oluştur": "Create codes",
  "Yeniden oluştur": "Create new codes",
  "Yeniden oluşturursan eski kodların hepsi geçersiz olur.": "If you create new codes, all your old ones stop working.",
  "Bu kodlar bir daha gösterilmeyecek. Şimdi kopyala ya da indir ve güvenli bir yere koy. Eski kodların artık çalışmıyor.":
    "These codes won't be shown again. Copy or download them now and put them somewhere safe. Your old codes no longer work.",
  "Yeni kurtarma kodların": "Your new recovery codes",
  "Bu pencereyi kapattığında {n} kod kalacak ve bir daha gösterilmeyecek.": (v) =>
    String(v.n) === "1"
      ? `When you close this, ${v.n} code will remain and it won't be shown again.`
      : `When you close this, ${v.n} codes will remain and they won't be shown again.`,
  "Dosya olarak indir (.txt)": "Download as a file (.txt)",
  "Kaydettim, kapat": "I've saved them, close",
  "Kopyalanamadı. Kodları elle seçip kopyala ya da dosya olarak indir.": "Couldn't copy. Select the codes by hand and copy them, or download them as a file.",
  "Booktions kurtarma kodları": "Booktions recovery codes",
  "Her kod yalnızca bir kez kullanılabilir.": "Each code can be used only once.",
};
