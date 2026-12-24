import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "@/lib/locale";

// The page shown when the root layout itself failed (app/global-error.tsx).
// It renders outside every provider, so it can't use `t`: it carries its own
// two-language text and reads the language cookie directly.
export const GLOBAL_ERROR_TEXT: Record<Locale, { label: string; title: string; body: string; retry: string; home: string }> = {
  tr: {
    label: "Sunucu hatası · 500",
    title: "Bir şeyler ters gitti",
    body: "Bu bizim tarafımızdaki bir hata. Yazdıkların kaybolmadı; tekrar denemek çoğu zaman yeter.",
    retry: "Tekrar dene",
    home: "Ana sayfa",
  },
  en: {
    label: "Server error · 500",
    title: "Something went wrong",
    body: "This one's on our side. What you wrote isn't lost; trying again usually works.",
    retry: "Try again",
    home: "Home page",
  },
  es: { label: "Error del servidor · 500", title: "Algo ha salido mal", body: "El error es nuestro. Lo que escribiste no se ha perdido; normalmente basta con reintentar.", retry: "Reintentar", home: "Inicio" },
  fr: { label: "Erreur du serveur · 500", title: "Une erreur s’est produite", body: "C’est de notre côté. Ce que vous avez écrit n’est pas perdu ; réessayer suffit généralement.", retry: "Réessayer", home: "Accueil" },
  it: { label: "Errore del server · 500", title: "Qualcosa è andato storto", body: "È un errore nostro. Ciò che hai scritto non è perso; di solito basta riprovare.", retry: "Riprova", home: "Pagina iniziale" },
  ru: { label: "Ошибка сервера · 500", title: "Что-то пошло не так", body: "Это ошибка на нашей стороне. Написанное не потеряно; обычно помогает повторить.", retry: "Повторить", home: "Главная" },
  zh: { label: "服务器错误 · 500", title: "出错了", body: "这是我们这边的问题。你写的内容没有丢失，通常重试即可。", retry: "重试", home: "首页" },
};

// The language in a `document.cookie` string, else the site default.
export function localeFromCookie(cookie: string): Locale {
  for (const part of cookie.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === LOCALE_COOKIE) {
      const value = rest.join("=");
      return isLocale(value) ? value : DEFAULT_LOCALE;
    }
  }
  return DEFAULT_LOCALE;
}
