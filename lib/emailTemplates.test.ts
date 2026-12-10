import { describe, expect, test } from "vitest";
import { DICTIONARY, EMAIL_TEMPLATES, renderEmail, resolveLocale, type EmailLocale, type EmailTemplate, type EmailVars } from "@/lib/emailTemplates";
import { LOGO, escapeHtml, renderLayout } from "@/lib/emailLayout";

const SITE = "https://booktions.test";
const LINK = `${SITE}/reset-password?token=abc_DEF-123`;
const VARS: Record<EmailTemplate, EmailVars> = {
  "verify-email": { code: "ABCDEF-GHJKLM-NPQRST-UVWXYZ", minutes: "30", username: "ada" },
  "password-reset": { link: LINK, minutes: "30", username: "ada" },
  "password-changed": { username: "ada" },
  "email-changed": { username: "ada", newEmail: "n***@example.com" },
  "recovery-codes-regenerated": { username: "ada" },
  "email-in-use": {},
};
const LOCALES: EmailLocale[] = ["tr", "en"];
const options = { siteUrl: SITE, supportEmail: "help@booktions.test" };

const everyMail = () => EMAIL_TEMPLATES.flatMap((template) => LOCALES.map((locale) => ({ template, locale, mail: renderEmail(template, locale, VARS[template], options) })));

describe("resolveLocale", () => {
  test("the first candidate that is a language we write mail in wins", () => {
    expect(resolveLocale("en", "tr", "tr")).toBe("en");
    expect(resolveLocale(undefined, "en", "tr")).toBe("en");
    expect(resolveLocale(null, undefined, "en")).toBe("en");
    expect(resolveLocale(undefined, "tr", "en")).toBe("tr");
  });
  test("what is not a supported language is skipped, and Turkish is the last resort", () => {
    expect(resolveLocale("fr", "de", "en")).toBe("en");
    expect(resolveLocale("EN", "")).toBe("tr");
    expect(resolveLocale()).toBe("tr");
    expect(resolveLocale(undefined, null)).toBe("tr");
  });
});

describe("the dictionaries", () => {
  const placeholders = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/gu)].map((m) => m[1]))].sort();
  const flatten = (locale: EmailLocale) => {
    const out: Record<string, string> = {};
    const dictionary = DICTIONARY[locale];
    for (const [key, value] of Object.entries(dictionary.common)) out[`common.${key}`] = value;
    for (const [name, copy] of Object.entries(dictionary.templates)) {
      for (const [field, value] of Object.entries(copy)) {
        if (Array.isArray(value)) value.forEach((line, i) => (out[`${name}.${field}.${i}`] = line));
        else out[`${name}.${field}`] = value as string;
      }
    }
    return out;
  };

  test("Turkish and English have the same keys", () => {
    expect(Object.keys(flatten("tr")).sort()).toEqual(Object.keys(flatten("en")).sort());
  });

  test("every line has the same placeholders in both languages, and is not empty", () => {
    const tr = flatten("tr");
    const en = flatten("en");
    for (const key of Object.keys(tr)) {
      expect(tr[key].trim(), `tr ${key}`).not.toBe("");
      expect(en[key].trim(), `en ${key}`).not.toBe("");
      expect(placeholders(en[key]), key).toEqual(placeholders(tr[key]));
    }
  });

  test("a language is really a language: the Turkish lines are not the English ones", () => {
    const tr = flatten("tr");
    const en = flatten("en");
    const same = Object.keys(tr).filter((key) => tr[key] === en[key] && !key.endsWith("site"));
    expect(same).toEqual([]);
  });
});

describe("every mail, in both languages", () => {
  test("has a subject, a plain-text part and an HTML part", () => {
    for (const { template, locale, mail } of everyMail()) {
      const where = `${template}/${locale}`;
      expect(mail.subject.trim(), where).not.toBe("");
      expect(mail.subject, where).not.toMatch(/[\r\n]/u);
      expect(mail.subject, where).toMatch(/^Booktions: /u);
      expect(mail.text.trim().length, where).toBeGreaterThan(40);
      expect(mail.text, where).not.toMatch(/<[a-z/][^>]*>/iu);
      expect(mail.html, where).toContain("<html lang=\"" + locale + "\"");
    }
  });

  test("says in its own language what to do if it was not you, in the text and in the HTML", () => {
    for (const { template, locale, mail } of everyMail()) {
      const expected = DICTIONARY[locale].common[["password-changed", "email-changed", "recovery-codes-regenerated"].includes(template) ? "ignoreWarning" : "ignore"];
      expect(mail.text, `${template}/${locale}`).toContain(expected);
      expect(mail.html, `${template}/${locale}`).toContain(escapeHtml(expected));
    }
  });

  test("is written in the language asked for", () => {
    expect(renderEmail("password-reset", "tr", VARS["password-reset"]).subject).toBe("Booktions: şifreni sıfırla");
    expect(renderEmail("password-reset", "en", VARS["password-reset"]).subject).toBe("Booktions: reset your password");
    expect(renderEmail("password-changed", "tr", VARS["password-changed"]).text).toContain("Merhaba ada,");
    expect(renderEmail("password-changed", "en", VARS["password-changed"]).text).toContain("Hello ada,");
  });

  test("fills the minutes, shows the code, the button and its plain link fallback", () => {
    const verify = renderEmail("verify-email", "en", VARS["verify-email"], options);
    expect(verify.text).toContain("ABCDEF-GHJKLM-NPQRST-UVWXYZ");
    expect(verify.html).toContain("ABCDEF-GHJKLM-NPQRST-UVWXYZ");
    expect(verify.text).toContain("30 minutes");
    expect(verify.text).not.toMatch(/\{\w+\}/u);

    const reset = renderEmail("password-reset", "en", VARS["password-reset"], options);
    expect(reset.text).toContain(LINK);
    expect(reset.html.split(`href="${LINK}"`)).toHaveLength(3); // the button and the plain link under it
    expect(reset.html).toContain("Choose a new password");
    expect(reset.html).toContain('bgcolor="#e3af64"');
    expect(reset.html).not.toMatch(/\{\w+\}/u);
  });

  test("the removed variant of the e-mail-changed mail says removed, the replaced one names the new address", () => {
    const replaced = renderEmail("email-changed", "en", VARS["email-changed"]);
    expect(replaced.text).toContain("n***@example.com");
    expect(replaced.subject).toBe("Booktions: your recovery e-mail changed");
    const removed = renderEmail("email-changed", "en", { username: "ada", newEmail: "" });
    expect(removed.subject).toBe("Booktions: your recovery e-mail was removed");
    expect(removed.text).not.toContain("replaced");
    expect(renderEmail("email-changed", "en", { username: "ada" }).subject).toBe(removed.subject);
  });

  test("the footer carries the site and the support address when they are known, and not when they are not", () => {
    const full = renderEmail("password-changed", "en", VARS["password-changed"], options);
    expect(full.text).toContain(`Site: ${SITE}`);
    expect(full.text).toContain("Support: help@booktions.test");
    expect(full.html).toContain('href="mailto:help@booktions.test"');
    const bare = renderEmail("password-changed", "en", VARS["password-changed"]);
    expect(bare.text).not.toContain("Support:");
    expect(bare.html).not.toContain("mailto:");
    expect(bare.html).not.toContain("<img");
  });

  test("a template missing a value it needs throws instead of sending a blank", () => {
    expect(() => renderEmail("verify-email", "en", { minutes: "30" })).toThrow(/needs code/u);
    expect(() => renderEmail("password-reset", "en", { minutes: "30", link: "  " })).toThrow(/needs link/u);
  });
});

describe("the layout is plain HTML 4.01 with CSS 2.1", () => {
  const FORBIDDEN: [string, RegExp][] = [
    ["flexbox", /display:\s*(?:inline-)?flex/iu],
    ["grid", /display:\s*(?:inline-)?grid/iu],
    ["rgba()", /rgba?\(/iu],
    ["hsl()", /hsla?\(/iu],
    ["border-radius", /border-radius/iu],
    ["box-shadow", /box-shadow|text-shadow/iu],
    ["a CSS variable", /var\(|--[a-z]/iu],
    ["a media query", /@media/iu],
    ["a web font", /@font-face|@import|font-display/iu],
    ["a script", /<script/iu],
    ["a javascript: URL", /javascript:/iu],
    ["an event handler", /\son[a-z]+\s*=/iu],
    ["an external stylesheet", /<link\b/iu],
    ["SVG", /<svg|\.svg/iu],
    ["a PNG or WebP picture", /\.(?:png|webp|gif)/iu],
    ["a positioned layout", /position:\s*(?:absolute|fixed|sticky)|float:/iu],
    ["calc()", /calc\(/iu],
    ["an HTML5 doctype", /<!doctype html>/iu],
  ];

  test("no mail uses anything newer", () => {
    for (const { template, locale, mail } of everyMail()) {
      for (const [what, pattern] of FORBIDDEN) expect(mail.html, `${template}/${locale} has ${what}`).not.toMatch(pattern);
    }
  });

  test("starts with the HTML 4.01 doctype and declares its encoding", () => {
    for (const { mail } of everyMail()) {
      expect(mail.html.startsWith('<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01 Transitional//EN"')).toBe(true);
      expect(mail.html).toContain('<meta http-equiv="Content-Type" content="text/html; charset=UTF-8">');
    }
  });

  test("lays out with tables: attributes first, a 600 pixel container, a header band on the navy", () => {
    const { html } = renderEmail("password-reset", "en", VARS["password-reset"], options);
    expect(html).toContain('<table border="0" cellpadding="0" cellspacing="0" width="600" align="center"');
    expect(html).toContain('bgcolor="#0f1939"');
    expect(html).toContain('bgcolor="#ffffff"');
    expect(html).toMatch(/font-family:Georgia/u);
    expect(html).toMatch(/font-family:Arial/u);
  });

  test("every picture is a JPEG with a width, a height, alt text and a full address", () => {
    for (const { template, locale, mail } of everyMail()) {
      const images = [...mail.html.matchAll(/<img\b[^>]*>/giu)].map((m) => m[0]);
      expect(images.length, `${template}/${locale}`).toBeGreaterThan(0);
      for (const image of images) {
        expect(image).toMatch(/\bsrc="https:\/\/booktions\.test\/email\/[\w@.-]+\.jpg"/u);
        expect(image).toMatch(/\bwidth="\d+"/u);
        expect(image).toMatch(/\bheight="\d+"/u);
        expect(image).toMatch(/\balt="[^"]+"/u);
      }
      expect(images[0]).toContain(`width="${LOGO.width}"`);
      expect(images[0]).toContain(`height="${LOGO.height}"`);
    }
  });

  test("without images the header still reads: a solid navy cell, with the name in it", () => {
    const { html } = renderEmail("password-changed", "en", VARS["password-changed"]);
    expect(html).toContain('bgcolor="#0f1939"');
    expect(html).toContain("Book<span");
  });

  test("the style block is minimal and the preheader is hidden text", () => {
    const { html } = renderEmail("password-reset", "en", VARS["password-reset"], options);
    const style = /<style[^>]*>([\s\S]*?)<\/style>/u.exec(html)![1];
    expect(style.length).toBeLessThan(200);
    expect(html).toMatch(/<div style="display:none;[^"]*">A link to choose a new password; valid for 30 minutes\.<\/div>/u);
  });
});

describe("nothing a value contains can break out", () => {
  const hostile = `<script>alert("x")</script> & "quoted" 'single'\nBcc: evil@example.com`;

  test("values are escaped in the HTML and flattened to one line in the text", () => {
    for (const locale of LOCALES) {
      const { html, text, subject } = renderEmail("email-changed", locale, { username: hostile, newEmail: hostile }, options);
      expect(html).not.toContain("<script>");
      expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &quot;quoted&quot; &#39;single&#39; Bcc: evil@example.com");
      expect(text).not.toMatch(/\nBcc:/u);
      expect(subject).not.toContain("\n");
    }
  });

  test("a code is escaped too", () => {
    const { html } = renderEmail("verify-email", "en", { code: `"><img src=x onerror=alert(1)>`, minutes: "30" }, options);
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&quot;&gt;&lt;img src=x onerror=alert(1)&gt;");
  });

  test("a link must be http(s), and is escaped in the attribute", () => {
    expect(() => renderEmail("password-reset", "en", { link: "javascript:alert(1)", minutes: "30" })).toThrow(/http/u);
    expect(() => renderEmail("password-reset", "en", { link: "not a link", minutes: "30" })).toThrow();
    expect(() => renderEmail("password-reset", "en", { link: "data:text/html,x", minutes: "30" })).toThrow();
    const { html } = renderEmail("password-reset", "en", { link: `${SITE}/r?a=1&b="2"`, minutes: "30" }, options);
    expect(html).not.toContain('b="2"');
    expect(html).toContain("a=1&amp;b=%222%22");
  });

  test("a hostile site address or support address is escaped", () => {
    const { html } = renderEmail("password-changed", "en", VARS["password-changed"], { siteUrl: 'https://x.test/"onmouseover="a', supportEmail: '"><b>@x' });
    expect(html).not.toContain('"onmouseover="');
    expect(html).not.toContain("<b>@x");
  });

  test("the layout on its own escapes what it is given", () => {
    const { html, text } = renderLayout({
      lang: "en",
      siteUrl: null,
      supportEmail: null,
      subject: "<s>",
      preheader: "<p>",
      title: "<t>",
      greeting: "<g>",
      paragraphs: ["<one>", "<two>"],
      code: "<c>",
      button: { label: "<b>", href: "https://x.test/?q=<>" },
      linkHint: "<h>",
      footer: { reason: "<r>", ignore: "<i>", site: "<s>", support: "<u>" },
    });
    expect(html).not.toMatch(/<(?:s|p|t|g|one|two|c|b|h|r|i|u)>/u);
    expect(text).toContain("<one>"); // text is text
  });
});
