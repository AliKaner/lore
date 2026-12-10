import type { Entry } from "@/lib/translate";

// Search results, link previews and sharing: the descriptions of the open
// pages, the share menu and the shared quote page.
export const SEO: Record<string, Entry> = {
  // Titles and descriptions of the open pages
  "Kullanım Şartları": "Terms of Use",
  "Gizlilik Politikası": "Privacy Policy",
  "Roman, öykü, şiir, köşe yazısı ve daha fazlası: Booktions'ta yazarların herkese açtığı yazıları keşfet.":
    "Novels, stories, poems, columns and more: discover the writings authors have opened to everyone on Booktions.",
  "Booktions'u kullanırken geçerli şartlar: hesabın, yazıların ve topluluk kuralları.":
    "The terms that apply when you use Booktions: your account, your writing and the community rules.",
  "Booktions hangi bilgileri neden saklar, nasıl korur ve verilerini nasıl silebilirsin.":
    "What information Booktions keeps and why, how it protects it, and how you can delete your data.",
  "Booktions'ta yazı, bölüm ve yazar ara.": "Search writings, chapters and writers on Booktions.",
  "Booktions'a giriş yap ya da ücretsiz hesap aç; yalnızca bir kullanıcı adı ve parola yeter.":
    "Sign in to Booktions or create a free account; a username and a password are all you need.",
  "@{username} Booktions'ta yazıyor.": "@{username} writes on Booktions.",
  "@{owner} tarafından hazırlanan okuma listesi.": "A reading list made by @{owner}.",
  "Booktions'ta bir okuma listesi.": "A reading list on Booktions.",
  "{kind} · {book}": "{kind} · {book}",
  "Okuma listesi": "Reading list",

  // Sharing
  "Paylaşma seçenekleri": "Share options",
  "Bağlantıyı kopyala": "Copy link",
  "Bağlantı kopyalanamadı.": "Couldn't copy the link.",
  "E-posta": "Email",

  // The shared quote page
  "Kitabı oku": "Read the book",

  // Errors from the server
  "Bu yazıdan alıntı paylaşılamaz.": "Quotes from this writing can't be shared.",
  "Bu alıntı bölümde bulunamadı.": "This passage wasn't found in the chapter.",
  "Bu bölümde çok fazla alıntı var.": "There are too many quotes in this chapter.",
};
