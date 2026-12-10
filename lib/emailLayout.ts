// The one layout every Booktions e-mail uses: a header band with the logo, a
// card with the content, a button, a divider and a footer. Pure: no imports.
//
// Written for the oldest mail clients: HTML 4.01 and CSS 2.1 only. Tables for
// layout (bgcolor, width, align, cellpadding as attributes), inline styles
// on every element, web-safe fonts, no CSS3 (no border-radius, shadows, rgba,
// variables, flex or grid), no script, no external stylesheet. Pictures are
// JPEG, have explicit width and height and alt text, and sit on a solid
// background colour, so the mail still reads with images blocked.

export const COLORS = {
  navy: "#0f1939",
  cream: "#f6f3e7",
  caramel: "#e3af64",
  caramelDark: "#c9923f",
  sapphire: "#516ac8",
  card: "#ffffff",
  border: "#e4dcc6",
  muted: "#535b78",
};

// The logo is public/email/logo@2x.jpg (scripts/email-logo.mjs makes it),
// shown at half its size so it stays sharp on a high-density screen.
export const LOGO = { path: "/email/logo@2x.jpg", width: 220, height: 56 };

const SERIF = "Georgia,'Times New Roman',Times,serif";
const SANS = "Arial,Helvetica,sans-serif";
const MONO = "'Courier New',Courier,monospace";

export type LayoutInput = {
  // The language of the mail (the <html lang>).
  lang: string;
  // The site's origin, for the logo and the footer link; null when unknown.
  siteUrl: string | null;
  // A support address for the footer, if the operator set one.
  supportEmail: string | null;
  subject: string;
  // The first line a mail list shows next to the subject.
  preheader: string;
  title: string;
  greeting: string;
  // The first paragraph introduces the code or the button, which come right
  // after it; the other paragraphs follow.
  paragraphs: string[];
  // A code to copy, set apart in monospace.
  code?: string;
  // A button, with the plain link under it.
  button?: { label: string; href: string };
  // Said under the button: "if it doesn't work, paste this link:".
  linkHint: string;
  // The small print under the divider.
  footer: { reason: string; ignore: string; site: string; support: string };
};

const ESCAPES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/gu, (char) => ESCAPES[char]);
}

// One line, no control characters: a value can't start a new line in a
// subject or a text body.
export function oneLine(text: string): string {
  return text.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/gu, " ").trim();
}

// An address a link may point to: http or https only.
export function safeHref(href: string): string {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    throw new Error("E-mail link is not an address.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("E-mail link must be http(s).");
  return url.href;
}

const paragraph = (html: string, style = "") =>
  `<p style="margin:0 0 16px 0;font-family:${SANS};font-size:15px;line-height:24px;color:${COLORS.navy};${style}">${html}</p>`;

function header(input: LayoutInput): string {
  const inner =
    input.siteUrl === null
      ? `<span style="font-family:${SERIF};font-size:30px;line-height:56px;color:${COLORS.cream};">Book<span style="color:${COLORS.caramel};">oo</span>tions</span>`
      : `<a href="${escapeHtml(input.siteUrl)}" style="text-decoration:none;"><img src="${escapeHtml(input.siteUrl + LOGO.path)}" width="${LOGO.width}" height="${LOGO.height}" alt="Booktions" border="0" style="display:block;border:0;color:${COLORS.cream};font-family:${SERIF};font-size:26px;"></a>`;
  return `<tr><td align="center" bgcolor="${COLORS.navy}" style="background-color:${COLORS.navy};padding:24px 20px;border-bottom:4px solid ${COLORS.caramel};">${
    input.siteUrl === null
      ? inner
      : `<table border="0" cellpadding="0" cellspacing="0" align="center"><tr><td align="center">${inner}</td></tr></table>`
  }</td></tr>`;
}

function button(label: string, href: string): string {
  return (
    `<table border="0" cellpadding="0" cellspacing="0" style="margin:8px 0 20px 0;"><tr>` +
    `<td align="center" bgcolor="${COLORS.caramel}" style="background-color:${COLORS.caramel};border:1px solid ${COLORS.caramelDark};">` +
    `<a href="${escapeHtml(href)}" style="display:block;padding:14px 32px;font-family:${SANS};font-size:16px;font-weight:bold;line-height:20px;color:${COLORS.navy};text-decoration:none;">${escapeHtml(label)}</a>` +
    `</td></tr></table>`
  );
}

function codeBox(code: string): string {
  return (
    `<table border="0" cellpadding="0" cellspacing="0" width="100%" style="margin:4px 0 20px 0;"><tr>` +
    `<td align="center" bgcolor="${COLORS.cream}" style="background-color:${COLORS.cream};border:1px solid ${COLORS.border};padding:16px 12px;font-family:${MONO};font-size:20px;font-weight:bold;line-height:28px;letter-spacing:2px;color:${COLORS.navy};">${escapeHtml(oneLine(code))}</td>` +
    `</tr></table>`
  );
}

export function renderLayout(input: LayoutInput): { html: string; text: string } {
  const href = input.button ? safeHref(input.button.href) : undefined;
  const small = (html: string) => `<p style="margin:0 0 10px 0;font-family:${SANS};font-size:12px;line-height:18px;color:${COLORS.muted};">${html}</p>`;

  const footerLines = [
    small(escapeHtml(input.footer.reason)),
    small(escapeHtml(input.footer.ignore)),
    ...(input.siteUrl === null
      ? []
      : [small(`${escapeHtml(input.footer.site)}: <a href="${escapeHtml(input.siteUrl)}" style="color:${COLORS.sapphire};">${escapeHtml(input.siteUrl.replace(/^https?:\/\//u, ""))}</a>`)]),
    ...(input.supportEmail === null
      ? []
      : [small(`${escapeHtml(input.footer.support)}: <a href="mailto:${escapeHtml(input.supportEmail)}" style="color:${COLORS.sapphire};">${escapeHtml(input.supportEmail)}</a>`)]),
  ].join("");

  const html = [
    `<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01 Transitional//EN" "http://www.w3.org/TR/html4/loose.dtd">`,
    `<html lang="${escapeHtml(input.lang)}"><head>`,
    `<meta http-equiv="Content-Type" content="text/html; charset=UTF-8">`,
    `<title>${escapeHtml(oneLine(input.subject))}</title>`,
    `<style type="text/css">body{margin:0;padding:0;}img{border:0;}a{color:${COLORS.sapphire};}</style>`,
    `</head>`,
    `<body bgcolor="${COLORS.cream}" style="margin:0;padding:0;background-color:${COLORS.cream};">`,
    `<div style="display:none;font-size:1px;line-height:1px;max-height:0;overflow:hidden;">${escapeHtml(oneLine(input.preheader))}</div>`,
    `<table border="0" cellpadding="0" cellspacing="0" width="100%" bgcolor="${COLORS.cream}" style="background-color:${COLORS.cream};"><tr><td align="center" style="padding:24px 10px;">`,
    `<table border="0" cellpadding="0" cellspacing="0" width="600" align="center" style="width:600px;max-width:100%;">`,
    header(input),
    `<tr><td bgcolor="${COLORS.card}" style="background-color:${COLORS.card};border-left:1px solid ${COLORS.border};border-right:1px solid ${COLORS.border};padding:32px 32px 16px 32px;">`,
    `<h1 style="margin:0 0 20px 0;font-family:${SERIF};font-size:26px;line-height:32px;font-weight:normal;color:${COLORS.navy};">${escapeHtml(oneLine(input.title))}</h1>`,
    paragraph(escapeHtml(oneLine(input.greeting))),
    ...input.paragraphs.slice(0, 1).map((line) => paragraph(escapeHtml(oneLine(line)))),
    ...(input.code === undefined ? [] : [codeBox(input.code)]),
    ...(href === undefined || input.button === undefined
      ? []
      : [
          button(input.button.label, href),
          small(`${escapeHtml(input.linkHint)}<br><a href="${escapeHtml(href)}" style="color:${COLORS.sapphire};">${escapeHtml(href)}</a>`),
        ]),
    ...input.paragraphs.slice(1).map((line) => paragraph(escapeHtml(oneLine(line)))),
    `</td></tr>`,
    `<tr><td bgcolor="${COLORS.card}" style="background-color:${COLORS.card};border-left:1px solid ${COLORS.border};border-right:1px solid ${COLORS.border};padding:0 32px;"><table border="0" cellpadding="0" cellspacing="0" width="100%"><tr><td height="1" bgcolor="${COLORS.border}" style="background-color:${COLORS.border};font-size:1px;line-height:1px;">&nbsp;</td></tr></table></td></tr>`,
    `<tr><td bgcolor="${COLORS.card}" style="background-color:${COLORS.card};border-left:1px solid ${COLORS.border};border-right:1px solid ${COLORS.border};border-bottom:1px solid ${COLORS.border};padding:20px 32px 12px 32px;">${footerLines}</td></tr>`,
    `</table></td></tr></table></body></html>`,
  ].join("");

  const text = [
    oneLine(input.title),
    oneLine(input.greeting),
    ...input.paragraphs.slice(0, 1).map(oneLine),
    ...(input.code === undefined ? [] : [oneLine(input.code)]),
    ...(href === undefined || input.button === undefined ? [] : [`${oneLine(input.button.label)}:\n${href}`]),
    ...input.paragraphs.slice(1).map(oneLine),
    [
      "--",
      oneLine(input.footer.reason),
      oneLine(input.footer.ignore),
      ...(input.siteUrl === null ? [] : [`${oneLine(input.footer.site)}: ${input.siteUrl}`]),
      ...(input.supportEmail === null ? [] : [`${oneLine(input.footer.support)}: ${oneLine(input.supportEmail)}`]),
    ].join("\n"),
  ].join("\n\n");

  return { html, text };
}
