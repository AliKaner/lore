// A small XML well-formedness check for tests: balanced tags, quoted attributes
// without raw "<", no stray "&", no control characters XML 1.0 forbids.
// Returns the first problem found, or null.
const FORBIDDEN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;
const BAD_AMP = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/;
const ATTRS = /^(?:\s+[A-Za-z_][\w:.-]*="[^"<]*")*\s*$/;

export function xmlProblem(xml: string): string | null {
  if (FORBIDDEN.test(xml)) return "forbidden control character";
  const body = xml
    .replace(/^\uFEFF/, "")
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!DOCTYPE[^>]*>/gi, "");
  const stack: string[] = [];
  let rootClosed = false;
  for (const token of body.match(/<[^>]*>|[^<]+/g) ?? []) {
    if (!token.startsWith("<")) {
      if (BAD_AMP.test(token)) return `bad "&" in text: ${token.slice(0, 40)}`;
      if (stack.length === 0 && token.trim()) return "text outside the root";
      continue;
    }
    const close = token.match(/^<\/([A-Za-z_][\w:.-]*)\s*>$/);
    if (close) {
      if (stack.pop() !== close[1]) return `unbalanced </${close[1]}>`;
      if (stack.length === 0) rootClosed = true;
      continue;
    }
    const open = token.match(/^<([A-Za-z_][\w:.-]*)([\s\S]*?)(\/?)>$/);
    if (!open) return `bad tag ${token.slice(0, 40)}`;
    if (!ATTRS.test(open[2])) return `bad attributes in ${token.slice(0, 60)}`;
    if (BAD_AMP.test(open[2])) return `bad "&" in attributes of ${token.slice(0, 60)}`;
    if (rootClosed) return "content after the root";
    if (!open[3]) stack.push(open[1]);
    else if (stack.length === 0) rootClosed = true;
  }
  if (stack.length > 0) return `unclosed <${stack[stack.length - 1]}>`;
  return rootClosed ? null : "no root element";
}
