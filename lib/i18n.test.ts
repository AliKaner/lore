// @vitest-environment node
import { describe, expect, test } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { EN } from "@/lib/i18n/en";
import "@/lib/i18n/catalogs/server";
import es from "@/lib/i18n/catalogs/es.json";
import fr from "@/lib/i18n/catalogs/fr.json";
import itCatalog from "@/lib/i18n/catalogs/it.json";
import ru from "@/lib/i18n/catalogs/ru.json";
import zh from "@/lib/i18n/catalogs/zh.json";
import { translate } from "@/lib/i18n";
import { ENTITY_KINDS } from "@/convex/entityKinds";
import { UPLOAD_ERRORS } from "@/convex/uploads";
import { KINDS } from "@/lib/writingKinds";
import { THEMES } from "@/lib/themes";
import { PAPERS } from "@/lib/paper";
import { SOUNDS } from "@/lib/writingModes";
import { FONT_GROUPS } from "@/lib/fonts";
import { AUTH_MESSAGES, AUTH_FALLBACK } from "@/lib/authErrors";
import { HELP_CATEGORIES } from "@/lib/helpGuide";
import { AI_IMAGE_TEXT } from "@/lib/aiImage";

const root = path.resolve(__dirname, "..");
const rel = (file: string) => path.relative(root, file).split(path.sep).join("/");

/* ------------------------------------------------------------------ */
/* Source scanning                                                     */
/* ------------------------------------------------------------------ */

function files(dir: string, out: string[] = []) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (name === "node_modules" || name === "_generated" || name.startsWith(".")) continue;
    if (statSync(full).isDirectory()) {
      if (name === "testing" || name === "test-utils") continue;
      files(full, out);
    } else if (/\.tsx?$/u.test(name) && !/\.test(util)?\.tsx?$/u.test(name) && !/\.testutil\.tsx?$/u.test(name)) out.push(full);
  }
  return out;
}

const parsed = new Map<string, ts.SourceFile>();
function load(file: string) {
  let sf = parsed.get(file);
  if (!sf) {
    sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    parsed.set(file, sf);
  }
  return sf;
}

// The interface (what the browser and the Next server render) and the
// backend (what Convex throws at the user).
const appFiles = ["app", "components", "lib"].flatMap((dir) => files(path.join(root, dir))).filter((f) => !rel(f).startsWith("lib/i18n/"));
const convexFiles = files(path.join(root, "convex"));
const catalogFiles = readdirSync(path.join(root, "lib/i18n"))
  .filter((name) => name.endsWith(".ts") && name !== "en.ts")
  .map((name) => path.join(root, "lib/i18n", name));

const HAS_LETTER = /\p{L}/u;
const TURKISH_LETTER = /[çğıöşüâîûÇĞİÖŞÜ]/u;

type Hit = { where: string; text: string };
const hit = (sf: ts.SourceFile, node: ts.Node, text: string): Hit => ({
  where: `${rel(sf.fileName)}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}`,
  text,
});
const show = (hits: Hit[]) => hits.map((h) => `${h.where}  ${JSON.stringify(h.text)}`);

function visit(sf: ts.SourceFile, fn: (node: ts.Node) => void) {
  const walk = (node: ts.Node) => {
    fn(node);
    ts.forEachChild(node, walk);
  };
  walk(sf);
}

// The text an expression shows, as far as it is spelled out in the source:
// string literals, the fixed parts of a template (kept in one piece, parts
// split by NUL, so `${}` gaps stay visible), the branches of `?:`, both sides
// of `??`, `||` and `+`, the right side of `&&`. Calls (t(…), format(…)) and
// comparisons show nothing here.
function staticText(node: ts.Node | undefined, out: { text: string; template: boolean }[] = []) {
  if (!node) return out;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) out.push({ text: node.text, template: false });
  else if (ts.isTemplateExpression(node)) {
    out.push({ text: [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join("\u0000"), template: true });
  } else if (ts.isConditionalExpression(node)) {
    staticText(node.whenTrue, out);
    staticText(node.whenFalse, out);
  } else if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node)) {
    staticText(node.expression, out);
  } else if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    if (op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.BarBarToken || op === ts.SyntaxKind.PlusToken) {
      staticText(node.left, out);
      staticText(node.right, out);
    } else if (op === ts.SyntaxKind.AmpersandAmpersandToken) staticText(node.right, out);
  }
  return out;
}

// The fixed words of an expression: each literal, and each fixed part of a template.
const wordsOf = (node: ts.Node | undefined) => staticText(node).flatMap((piece) => piece.text.split("\u0000"));

// A Tailwind-style class token ("bg-caramel", "text-sm"), not a word.
const CLASS_TOKEN = /^[a-z0-9]+(?:-[\w[\]#.%/:()]+)+$/u;

const calleeName = (call: ts.CallExpression) =>
  ts.isIdentifier(call.expression) ? call.expression.text : ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text : "";

// A literal handed to t(…) / translate(locale, …): the argument holding the
// text.
function translatedArgument(call: ts.CallExpression) {
  const name = calleeName(call);
  if (name === "t") return call.arguments[0];
  if (name === "translate") return call.arguments[1];
  return undefined;
}

function insideTranslation(node: ts.Node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isCallExpression(p) && translatedArgument(p) && p.arguments.some((arg) => arg.pos <= node.pos && node.end <= arg.end)) return true;
  }
  return false;
}

// Every literal passed to t("…"), across the app; a template with `${}` or a
// concatenation can't be looked up, so it is reported instead.
function translatedLiterals() {
  const found = new Map<string, string>();
  const dynamic: Hit[] = [];
  for (const file of appFiles) {
    const sf = load(file);
    visit(sf, (node) => {
      if (!ts.isCallExpression(node)) return;
      const arg = translatedArgument(node);
      if (!arg) return;
      for (const piece of staticText(arg)) {
        if (piece.template) dynamic.push(hit(sf, node, piece.text.replace(/\u0000/gu, "${…}")));
        else if (piece.text.trim()) found.set(piece.text, hit(sf, node, piece.text).where);
      }
      if (ts.isBinaryExpression(arg) && arg.operatorToken.kind === ts.SyntaxKind.PlusToken) dynamic.push(hit(sf, node, arg.getText()));
    });
  }
  return { found, dynamic };
}

// Every message a Convex function throws at the user.
function serverMessages() {
  const found = new Map<string, string>();
  const dynamic: Hit[] = [];
  for (const file of convexFiles) {
    if (OPERATOR_ONLY.has(rel(file))) continue;
    const sf = load(file);
    visit(sf, (node) => {
      if (!ts.isNewExpression(node) || !ts.isIdentifier(node.expression) || node.expression.text !== "Error") return;
      for (const piece of staticText(node.arguments?.[0])) {
        if (piece.template) dynamic.push(hit(sf, node, piece.text.replace(/\u0000/gu, "${…}")));
        else if (piece.text.trim()) found.set(piece.text, rel(file));
      }
    });
  }
  return { found, dynamic };
}

const missing = (texts: Iterable<string>) => [...texts].filter((text) => text.trim() && !Object.hasOwn(EN, text));

/* ------------------------------------------------------------------ */
/* What is deliberately not translated                                 */
/* ------------------------------------------------------------------ */

// Backend scripts only an operator runs (importing public-domain classics,
// granting Plus by hand, filling a database with mock data): their messages never reach a reader.
const OPERATOR_ONLY = new Set(["convex/admin.ts", "convex/classics.ts", "convex/seed.ts"]);

// Files that carry both languages themselves, or whose Turkish is data and
// not interface text.
const OWN_BILINGUAL_TEXT = new Set([
  "app/privacy/page.tsx", // the policy is written out in both languages
  "app/terms/page.tsx", // the terms are written out in both languages
  "lib/site.ts", // SITE_TEXT: a title and description per language
  "lib/globalErrorText.ts", // the layout-less error page's own two-language text
  "lib/emailTemplates.ts", // the e-mails are written out in both languages (the account's own language picks one on the server)
  "lib/poetry.ts", // rhyme analysis: Turkish suffix lists and scheme names, with their English table
  "lib/poetryExtension.ts", // the editor's rhyme hints, in the poem's language
  "lib/nameGenerator.ts", // name data, not interface text
  "lib/punctuation.ts", // Turkish abbreviations, not interface text
  "lib/lyrics.ts", // the pattern that recognises a song section heading, either language
  "lib/useNow.ts", // "az önce" / "just now" picked by locale next to Intl.RelativeTimeFormat
  "lib/epub.ts", // the e-book's contents heading in the book's own language
  "lib/exportFormats.ts", // the transliteration table of a file name
  "lib/i18n.tsx", // the language list names each language in itself
  "app/layout.tsx", // search-engine keywords in both languages
  "app/opengraph-image.tsx", // the site's social card is bilingual on purpose (crawlers send no cookie)
  "components/Goals.tsx", // weekday initials per language
]);

// Text that reads the same in every language, or names a language or a
// product: never translated.
const UNTRANSLATED_TEXT = new Set([
  // the brand and the product
  "Booktions", "Booktions Plus", "← Booktions", "© 2026 Booktions", "B", "ktions",
  // the languages, each in itself, and the bilingual switch
  "Türkçe", "English", "Français", "Italiano", "Español", "Русский", "中文", "Language / Dil",
  // keys, units and codes
  "Ctrl+S", "Enter", "(Esc)", "COMBO ×", "&gt;", "pt", "em", "px", "XP", "PDF", "Markdown", "Smut",
  // a kind named the same in both languages
  "Journal",
  // a product name beside a translated one, and a keyboard shortcut
  "/ Docs", "(Ctrl/⌘+K)",
  // examples and demo content on the landing and sign-in pages
  "a e i o u", "b c d f g…", "me- -lr -tr -hen- -han", "selinaras", "https://…", "7F3K2A",
  "Selin", "Selin Aras", "li", "m", "anı", "DA", "Deniz Aksoy ·", "EK", "Ece K.", "MK", "Mert Kaya", "SA",
  // a font specimen of the Turkish letters
  "ĞğŞşİıÇçÖöÜü",
  // font families and paper sizes are proper names and codes
  "Cormorant Garamond", "Playfair Display", "Marcellus", "Cinzel", "Grenze Gotisch", "Texturina", "Pirata One",
  "Almendra", "Metamorphous", "Cinzel Decorative", "Pinyon Script", "Great Vibes", "Sancreek", "Jim Nightshade", "My Soul", "Exo 2", "Oxanium", "Michroma",
  "Audiowide", "A5", "B5", "A4", "B4", "A3", "B3",
  // the static `alt` of a social card (Next.js needs a constant)
  "Booktions'ta bir yazı",
  // a default title stored in the database when a writing has none, and a
  // developer-only message
  "Kısa not", "Adsız dünya", "useToast, ToastProvider içinde kullanılmalı.",
]);

const isAllowed = (file: string, text: string) => OWN_BILINGUAL_TEXT.has(file) || UNTRANSLATED_TEXT.has(text.trim());

/* ------------------------------------------------------------------ */
/* The tests                                                           */
/* ------------------------------------------------------------------ */

function stringsIn(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => stringsIn(v, out));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => stringsIn(v, out));
  return out;
}

describe("English", () => {
  test("every t() string has an English version", () => {
    const { found } = translatedLiterals();
    const gaps = missing(found.keys()).map((text) => `${found.get(text)}: ${text}`);
    expect(gaps).toEqual([]);
  });

  test("t() is only given text it can look up: no template literals or concatenation", () => {
    expect(show(translatedLiterals().dynamic)).toEqual([]);
  });

  test("every server error has an English version", () => {
    const { found } = serverMessages();
    const gaps = missing(found.keys()).map((text) => `${found.get(text)}: ${text}`);
    expect(gaps).toEqual([]);
  });

  test("server errors have fixed text: an interpolated message can't be translated", () => {
    expect(show(serverMessages().dynamic)).toEqual([]);
  });

  test("the upload messages thrown through a constant have English versions", () => {
    expect(missing(Object.values(UPLOAD_ERRORS))).toEqual([]);
  });

  test("kinds, themes, papers and sounds read in English", () => {
    const skip = new Set(["key", "type", "slug", "glyph", "id", "href", "kinds", "swatch", "scheme"]);
    const labels: string[] = [];
    const collect = (value: unknown) => {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        for (const [key, inner] of Object.entries(value)) if (!skip.has(key)) collect(inner);
      } else if (Array.isArray(value)) value.forEach(collect);
      else if (typeof value === "string") labels.push(value);
    };
    collect(ENTITY_KINDS);
    collect(Object.values(KINDS).map(({ template: _template, ...rest }) => rest));
    collect(THEMES);
    collect(PAPERS.map((p) => ({ note: p.note })));
    collect(SOUNDS);
    collect(FONT_GROUPS);
    collect(AUTH_MESSAGES);
    labels.push(AUTH_FALLBACK);
    collect(HELP_CATEGORIES);
    collect(AI_IMAGE_TEXT);
    expect(missing(labels.filter((l) => /\p{L}/u.test(l) && !/^[A-Z]\d$/u.test(l) && !UNTRANSLATED_TEXT.has(l)))).toEqual([]);
    expect(stringsIn([]).length).toBe(0);
  });

  test("every kind's unit has a count phrase with its own plural (the writing desk)", () => {
    const units = new Set(Object.values(KINDS).map((kind) => kind.unit));
    for (const unit of units) {
      const key = `{n} ${unit.toLocaleLowerCase("tr-TR")}`;
      expect(Object.hasOwn(EN, key), key).toBe(true);
      const one = translate("en", key, { n: 1 });
      const many = translate("en", key, { n: 3 });
      expect(one, key).toMatch(/^1 \w+$/u);
      expect(many, key).toMatch(/^3 \w+$/u);
      expect(one.split(" ")[1], key).not.toBe(many.split(" ")[1]);
    }
  });

  test("placeholders and plurals fill in", () => {
    expect(translate("tr", "{n} kelime", { n: 3 })).toBe("3 kelime");
    expect(translate("en", "{n} kelime", { n: 1 })).toBe("1 word");
    expect(translate("en", "{n} kelime", { n: 3 })).toBe("3 words");
    // A wrapped server error is matched by its message.
    expect(
      translate("en", "[CONVEX M(books:update)] Server Error\nUncaught Error: Giriş yapmalısın.\n    at handler"),
    ).toBe("You need to sign in.");
  });
});

describe("what the interface shows outside t()", () => {
  // Text and attributes a reader sees or hears.
  const TEXT_ATTRIBUTES = new Set(["aria-label", "aria-description", "aria-roledescription", "aria-placeholder", "title", "placeholder", "alt"]);
  // Catalog fields that are shown through t() where they are rendered.
  const CATALOG_FIELDS = new Set(["label", "hint", "title", "description", "text", "note", "detail", "pitch", "tagline", "heading", "summary"]);

  const letters = (text: string) => HAS_LETTER.test(text);

  test("no JSX text, aria-label, title, placeholder or alt carries a literal that bypasses t()", () => {
    const hits: Hit[] = [];
    for (const file of appFiles) {
      const sf = load(file);
      const name = rel(file);
      visit(sf, (node) => {
        if (ts.isJsxText(node)) {
          if (letters(node.text) && !isAllowed(name, node.text.trim().replace(/\s+/gu, " "))) hits.push(hit(sf, node, node.text.trim().replace(/\s+/gu, " ")));
        } else if (ts.isJsxExpression(node) && node.expression && (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))) {
          for (const text of wordsOf(node.expression)) {
            if (letters(text) && !isAllowed(name, text)) hits.push(hit(sf, node, text));
          }
        } else if (ts.isJsxAttribute(node) && node.initializer && TEXT_ATTRIBUTES.has(node.name.getText())) {
          const texts = ts.isStringLiteral(node.initializer) ? [node.initializer.text] : ts.isJsxExpression(node.initializer) ? wordsOf(node.initializer.expression) : [];
          for (const text of texts) {
            if (letters(text) && !isAllowed(name, text)) hits.push(hit(sf, node, `${node.name.getText()}=${text}`));
          }
        }
      });
    }
    expect(show(hits)).toEqual([]);
  });

  test("a label, hint, title or description written into a catalog has an English version", () => {
    const hits: Hit[] = [];
    for (const file of appFiles) {
      const name = rel(file);
      const sf = load(file);
      visit(sf, (node) => {
        if (!ts.isPropertyAssignment(node) || !(ts.isIdentifier(node.name) || ts.isStringLiteral(node.name)) || !CATALOG_FIELDS.has(node.name.text)) return;
        for (const text of wordsOf(node.initializer)) {
          if (letters(text) && !Object.hasOwn(EN, text) && !CLASS_TOKEN.test(text.trim()) && !isAllowed(name, text)) hits.push(hit(sf, node, text));
        }
      });
    }
    expect(show(hits)).toEqual([]);
  });

  test("no Turkish-lettered string in the app and no Turkish message in the backend escapes the English table", () => {
    const hits: Hit[] = [];
    const scan = (list: string[], skipFile: (name: string) => boolean) => {
      for (const file of list) {
        const name = rel(file);
        if (skipFile(name)) continue;
        const sf = load(file);
        visit(sf, (node) => {
          let text: string | undefined;
          if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) text = node.text;
          else if (ts.isJsxText(node)) text = node.text.trim().replace(/\s+/gu, " ");
          if (!text || !TURKISH_LETTER.test(text)) return;
          if (node.parent && (ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent))) return;
          if (insideTranslation(node)) return; // checked by the t() test
          if (Object.hasOwn(EN, text.trim()) || UNTRANSLATED_TEXT.has(text.trim())) return;
          hits.push(hit(sf, node, text));
        });
      }
    };
    scan(appFiles, (name) => OWN_BILINGUAL_TEXT.has(name));
    scan(convexFiles, (name) => OPERATOR_ONLY.has(name));
    expect(show(hits)).toEqual([]);
  });

  test("the exemptions are still needed: each names a file or text that exists", () => {
    const names = new Set([...appFiles, ...convexFiles].map(rel));
    for (const name of [...OWN_BILINGUAL_TEXT, ...OPERATOR_ONLY]) expect(names.has(name), name).toBe(true);
  });
});

describe("the English catalogs", () => {
  // Source scanning: a duplicate inside one object literal, or between two
  // catalogs, silently lets the later one win at runtime.
  test("no Turkish key is defined twice, in one catalog or across catalogs", () => {
    const seen = new Map<string, string>();
    const dupes: string[] = [];
    for (const file of catalogFiles) {
      const sf = load(file);
      visit(sf, (node) => {
        if (!ts.isPropertyAssignment(node) || !(ts.isStringLiteral(node.name) || ts.isNoSubstitutionTemplateLiteral(node.name))) return;
        const where = hit(sf, node, node.name.text).where;
        const earlier = seen.get(node.name.text);
        if (earlier) dupes.push(`${JSON.stringify(node.name.text)}: ${earlier} and ${where}`);
        else seen.set(node.name.text, where);
      });
    }
    expect(dupes).toEqual([]);
  });

  test("the merged table has exactly the keys the catalogs define", () => {
    const keys = new Set<string>();
    for (const file of catalogFiles) {
      visit(load(file), (node) => {
        if (ts.isPropertyAssignment(node) && (ts.isStringLiteral(node.name) || ts.isNoSubstitutionTemplateLiteral(node.name))) keys.add(node.name.text);
      });
    }
    expect([...keys].sort()).toEqual(Object.keys(EN).sort());
  });

  test("every English entry has a non-empty text and keeps its Turkish source's placeholders", () => {
    const names = (text: string) => [...new Set([...text.matchAll(/\{(\w+)\}/gu)].map((m) => m[1]))].sort();
    const bad: string[] = [];
    for (const [key, entry] of Object.entries(EN)) {
      const vars = Object.fromEntries(names(key).map((name) => [name, 2]));
      for (const value of typeof entry === "function" ? [entry({ ...vars }), entry(Object.fromEntries(Object.keys(vars).map((k) => [k, 1])))] : [entry]) {
        if (typeof value !== "string" || value.trim() === "") bad.push(`${key}: empty`);
        else if (typeof entry === "string" && names(value).join() !== names(key).join()) bad.push(`${key}: placeholders ${names(value).join(",")} vs ${names(key).join(",")}`);
        else if (typeof entry === "function" && /\{\w+\}|undefined|NaN/u.test(value)) bad.push(`${key}: unfilled ${value}`);
      }
    }
    expect(bad).toEqual([]);
  });

  test("a function entry shows its count: one and many differ by more than the number", () => {
    const bad: string[] = [];
    for (const [key, entry] of Object.entries(EN)) {
      if (typeof entry !== "function") continue;
      const names = [...new Set([...key.matchAll(/\{(\w+)\}/gu)].map((m) => m[1]))];
      const one = entry(Object.fromEntries(names.map((n) => [n, 1])));
      const many = entry(Object.fromEntries(names.map((n) => [n, 2])));
      if (one.replace(/1/gu, "#") === many.replace(/2/gu, "#")) bad.push(key);
      // The count arrives as a formatted string ("1", "1,234") as often as a number.
      if (entry(Object.fromEntries(names.map((n) => [n, "1"]))) !== one) bad.push(`${key} (string count)`);
    }
    expect(bad).toEqual([]);
  });

  // An English entry nothing asks for is dead weight, or a sign the source
  // text changed and the interface now shows the Turkish (the t() test would
  // catch that side). Every string in the code and the backend counts as a
  // reference: catalogs are looked up with t(variable).
  test("no English entry is orphaned: its Turkish key appears somewhere in the code", () => {
    const strings = new Set<string>();
    for (const file of [...appFiles, ...convexFiles, path.join(root, "proxy.ts")]) {
      visit(load(file), (node) => {
        if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) strings.add(node.text);
        else if (ts.isJsxText(node)) strings.add(node.text.trim().replace(/\s+/gu, " "));
      });
    }
    const orphans = Object.keys(EN).filter((key) => !strings.has(key));
    expect(orphans).toEqual([]);
  });
});

describe("the other languages", () => {
  const catalogs = { es, fr, it: itCatalog, ru, zh } as unknown as Record<string, Record<string, string | { n: string; f: string[] }>>;
  const holes = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort();

  test.each(Object.keys(catalogs))("%s has every entry English has, and nothing else", (locale) => {
    expect(Object.keys(EN).filter((key) => !Object.hasOwn(catalogs[locale], key))).toEqual([]);
    expect(Object.keys(catalogs[locale]).filter((key) => !Object.hasOwn(EN, key))).toEqual([]);
  });

  test.each(Object.keys(catalogs))("%s keeps the placeholders", (locale) => {
    const broken = Object.entries(catalogs[locale]).filter(([key, entry]) => {
      // A form for one of something may spell the number out.
      if (typeof entry !== "string") return entry.f.some((form) => holes(form).some((hole) => !holes(key).includes(hole)) || !form.trim());
      return holes(entry).join() !== holes(key).join() || !entry.trim();
    });
    expect(broken.map(([key]) => key)).toEqual([]);
  });

  test("counts take the language's own plural, also when already formatted", () => {
    expect(translate("fr", "{n} kelime", { n: 1 })).toBe("1 mot");
    expect(translate("es", "{n} kelime", { n: 3 })).toBe("3 palabras");
    expect(translate("ru", "{n} kelime", { n: 2 })).toBe("2 слова");
    expect(translate("ru", "{n} kelime", { n: 5 })).toBe("5 слов");
    expect(translate("ru", "{n} kelime", { n: 21 })).toBe("21 слово");
    expect(translate("ru", "{n} kelime", { n: "1.005" })).toBe("1.005 слов");
  });
});
