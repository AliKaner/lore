export type TextInsights = {
  words: number;
  sentences: number;
  longSentences: number;
  repeats: { word: string; count: number }[];
};

function plainText(content: string) {
  try {
    const doc = JSON.parse(content) as { content?: unknown[] };
    // Plain text that happens to be valid JSON ("1984", "null") is still plain text.
    if (!doc || typeof doc !== "object") return content;
    const visit = (node: unknown): string => {
      if (!node || typeof node !== "object") return "";
      const value = node as { text?: unknown; content?: unknown[]; type?: unknown };
      if (typeof value.text === "string") return value.text;
      if (value.type === "hardBreak") return "\n";
      const body = value.content?.map(visit).join("") ?? "";
      return value.type === "paragraph" || value.type === "heading" ? `${body}\n` : body;
    };
    return doc.content?.map(visit).join("") ?? "";
  } catch {
    return content;
  }
}

export function textInsights(content: string): TextInsights {
  const text = plainText(content).replace(/\s+/gu, " ").trim();
  const tokens = text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? [];
  const counts = new Map<string, number>();
  for (const token of tokens) {
    const word = token.toLocaleLowerCase("tr-TR");
    if (word.length >= 4) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const sentences = text.split(/[.!?…]+(?=\s|$)/u).map((part) => part.trim()).filter(Boolean);
  return {
    words: tokens.length,
    sentences: sentences.length,
    longSentences: sentences.filter((sentence) => (sentence.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length > 28).length,
    repeats: [...counts.entries()]
      .filter(([, count]) => count >= 3)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "tr"))
      .slice(0, 5)
      .map(([word, count]) => ({ word, count })),
  };
}
