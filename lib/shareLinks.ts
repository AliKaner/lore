// Where a page can be shared when the browser has no share sheet of its own
// (navigator.share): the address to open for each network, made from the
// page's canonical address and a short title. Nothing is added to the
// address (no tracking parameters).

export type ShareTargetId = "x" | "whatsapp" | "telegram" | "facebook" | "email";

export function shareTargets(url: string, title: string): { id: ShareTargetId; href: string }[] {
  const u = encodeURIComponent(url);
  const text = encodeURIComponent(title);
  return [
    { id: "x", href: `https://x.com/intent/post?text=${text}&url=${u}` },
    { id: "whatsapp", href: `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}` },
    { id: "telegram", href: `https://t.me/share/url?url=${u}&text=${text}` },
    { id: "facebook", href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { id: "email", href: `mailto:?subject=${text}&body=${u}` },
  ];
}
