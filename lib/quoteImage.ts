// The picture of a quote a reader posts or saves, drawn on a canvas in the
// browser: what the dialog shows is the file that goes out.

export type QuoteFormat = "square" | "wide" | "story";
export const QUOTE_FORMATS: Record<QuoteFormat, { width: number; height: number; label: string }> = {
  square: { width: 1080, height: 1080, label: "1:1" },
  wide: { width: 1600, height: 900, label: "16:9" },
  story: { width: 1080, height: 1920, label: "9:16" },
};

export type QuoteStyle = "theme" | "paper" | "night" | "sage" | "ink";
export type QuoteColors = { background: string; ink: string; accent: string };
// "theme" takes the reader's own theme colours (see the dialog).
export const QUOTE_STYLES: Record<Exclude<QuoteStyle, "theme">, QuoteColors & { label: string }> = {
  paper: { label: "Kâğıt", background: "#f6f3e7", ink: "#0f1939", accent: "#9a6a22" },
  night: { label: "Gece", background: "#0f1939", ink: "#f6f3e7", accent: "#e3af64" },
  sage: { label: "Adaçayı", background: "#dfe8da", ink: "#1f2f22", accent: "#4f7a58" },
  ink: { label: "Siyah", background: "#0b0b0d", ink: "#f4f4f2", accent: "#9b9b97" },
};

// A passage that is already inside quotation marks gets no second pair.
export function unquote(text: string) {
  const trimmed = text.trim();
  const match = /^["“«]([^"“”«»]*)["”»]$/u.exec(trimmed);
  return match ? match[1].trim() : trimmed;
}

// Words into lines no wider than `width`; a word longer than a line is cut.
export function wrapLines(text: string, width: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (let word of text.split(/\s+/u).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined) <= width) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    while (measure(word) > width && word.length > 1) {
      let cut = word.length - 1;
      while (cut > 1 && measure(word.slice(0, cut)) > width) cut--;
      lines.push(word.slice(0, cut));
      word = word.slice(cut);
    }
    line = word;
  }
  if (line) lines.push(line);
  return lines;
}

export type QuoteCardContent = { quote: string; title: string; source: string };

export function drawQuoteCard(
  canvas: HTMLCanvasElement,
  card: QuoteCardContent,
  format: QuoteFormat,
  colors: QuoteColors,
  family: string,
  mark: CanvasImageSource | null,
) {
  const { width, height } = QUOTE_FORMATS[format];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const pad = Math.round(width * 0.09);
  const inner = width - pad * 2;

  ctx.fillStyle = colors.background;
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";

  // The largest size at which the passage fits between the margins.
  const room = height - pad * 2 - 300;
  let size = 84;
  let lines: string[] = [];
  for (; size >= 26; size -= 2) {
    ctx.font = `500 ${size}px ${family}`;
    lines = wrapLines(`“${unquote(card.quote)}”`, inner, (s) => ctx.measureText(s).width);
    if (lines.length * size * 1.3 <= room) break;
  }
  const lineHeight = size * 1.3;
  const block = lines.length * lineHeight;
  let y = (height - block - 130) / 2 + size;
  ctx.fillStyle = colors.ink;
  for (const line of lines) {
    ctx.fillText(line, width / 2, y);
    y += lineHeight;
  }

  ctx.fillStyle = colors.accent;
  ctx.fillRect(width / 2 - 36, y - size + 34, 72, 3);
  const fit = (text: string) => {
    if (ctx.measureText(text).width <= inner) return text;
    let cut = text;
    while (cut.length > 1 && ctx.measureText(`${cut}…`).width > inner) cut = cut.slice(0, -1);
    return `${cut.trimEnd()}…`;
  };
  ctx.font = `600 40px ${family}`;
  ctx.fillText(fit(card.title), width / 2, y - size + 96);
  if (card.source) {
    ctx.globalAlpha = 0.75;
    ctx.fillStyle = colors.ink;
    ctx.font = `400 34px ${family}`;
    ctx.fillText(fit(card.source), width / 2, y - size + 146);
    ctx.globalAlpha = 1;
  }

  ctx.fillStyle = colors.ink;
  ctx.globalAlpha = 0.8;
  ctx.font = `500 34px ${family}`;
  const brand = "Booktions";
  const brandWidth = ctx.measureText(brand).width;
  const owl = mark ? 56 : 0;
  const left = (width - brandWidth - (owl ? owl + 10 : 0)) / 2;
  if (mark) ctx.drawImage(mark, left, height - pad / 2 - 62, owl, owl);
  ctx.textAlign = "left";
  ctx.fillText(brand, left + (owl ? owl + 10 : 0), height - pad / 2 - 22);
  ctx.globalAlpha = 1;
}

// The words that go with the picture or the link on X, which holds 280
// characters and counts every link as 23.
export function postText(quote: string, title: string) {
  const tail = ` — ${title}`;
  const room = 280 - 24 - 2 - tail.length;
  const words = unquote(quote);
  const cut = words.length > room ? `${words.slice(0, Math.max(0, room - 1)).trimEnd()}…` : words;
  return `“${cut}”${tail}`;
}

// A passage no longer than a card holds, ending on a whole word. It stays a
// piece of the text as written, which is what sharing it checks.
export function cutQuote(text: string, max: number) {
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const space = text[max] === " " ? max : head.lastIndexOf(" ");
  return space > max / 2 ? head.slice(0, space).trimEnd() : head;
}
