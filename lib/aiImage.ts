// What a "generate with AI" button offers a picture for: its name, and the
// tooltip that says why it can't be pressed yet. Turkish source text; the
// component translates it.
export type AiImageSubject = "picture" | "cover" | "avatar" | "wallpaper" | "map" | "plan";

export const AI_IMAGE_TEXT: Record<AiImageSubject, { label: string; hint: string }> = {
  picture: { label: "AI ile görsel üret", hint: "Yakında: yazdığın tanımdan görsel üretilecek" },
  cover: { label: "AI ile kapak üret", hint: "Yakında: kitabının bilgilerinden kapak üretilecek" },
  avatar: { label: "AI ile profil resmi üret", hint: "Yakında: tarif ettiğin bir profil resmi üretilecek" },
  wallpaper: { label: "AI ile duvar kağıdı üret", hint: "Yakında: tarif ettiğin bir duvar kağıdı üretilecek" },
  map: { label: "AI ile harita üret", hint: "Yakında: yazdığın tanımdan harita üretilecek" },
  plan: { label: "AI ile plan üret", hint: "Yakında: yazdığın tanımdan plan üretilecek" },
};

// The subject for a record's single-picture field, by its key; any other
// field is an ordinary picture.
export function aiSubjectForSlot(key: string): AiImageSubject {
  return key === "map" || key === "plan" ? key : "picture";
}
