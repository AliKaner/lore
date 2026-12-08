import {
  BookOpen,
  Castle,
  Cat,
  Clock,
  Compass,
  Crown,
  Eye,
  Feather,
  FlaskConical,
  Flag,
  Flame,
  Gem,
  Heart,
  Key,
  Lightbulb,
  Map as MapIcon,
  MapPin,
  Moon,
  Mountain,
  Music,
  Scroll,
  Search,
  Shield,
  Ship,
  Skull,
  Sparkles,
  Star,
  Sun,
  Swords,
  TreePine,
  User,
  Users,
  type LucideIcon,
} from "lucide-react";
import { PROJECT_COLORS, PROJECT_ICONS, PROJECT_PRESETS, type ProjectColor, type ProjectIcon, type ProjectPreset } from "@/convex/projectStyle";
import type { TreeItem } from "@/lib/projectTree";

// The colours folders and documents can wear. `hex` is the icon's colour (it
// reads on light and dark pages alike); `label` is a t() key.
export const COLOR_INFO: Record<ProjectColor, { hex: string; label: string }> = {
  rose: { hex: "#d9576b", label: "Gül" },
  amber: { hex: "#d98a2b", label: "Kehribar" },
  lime: { hex: "#6fa23b", label: "Yeşil" },
  teal: { hex: "#2f9d95", label: "Turkuaz" },
  sky: { hex: "#3d8bd9", label: "Mavi" },
  violet: { hex: "#8b63d6", label: "Mor" },
  slate: { hex: "#7b8494", label: "Gri" },
};

export const ICON_COMPONENTS: Record<ProjectIcon, LucideIcon> = {
  user: User,
  users: Users,
  pin: MapPin,
  map: MapIcon,
  castle: Castle,
  swords: Swords,
  scroll: Scroll,
  book: BookOpen,
  lightbulb: Lightbulb,
  flag: Flag,
  clock: Clock,
  heart: Heart,
  skull: Skull,
  star: Star,
  gem: Gem,
  tree: TreePine,
  ship: Ship,
  flask: FlaskConical,
  music: Music,
  search: Search,
  crown: Crown,
  flame: Flame,
  moon: Moon,
  sun: Sun,
  mountain: Mountain,
  sparkles: Sparkles,
  feather: Feather,
  compass: Compass,
  shield: Shield,
  key: Key,
  eye: Eye,
  cat: Cat,
};

export { PROJECT_COLORS, PROJECT_ICONS, PROJECT_PRESETS };

export function colorHex(color: string | null | undefined): string | null {
  return color && color in COLOR_INFO ? COLOR_INFO[color as ProjectColor].hex : null;
}

export function iconFor(icon: string | null | undefined): LucideIcon | null {
  return icon && icon in ICON_COMPONENTS ? ICON_COMPONENTS[icon as ProjectIcon] : null;
}

// What a folder kind is: its name, a line about it, how it starts out, and the
// headings a new document in it begins with. Wording is t() keys (English in
// lib/i18n/kinds.ts).
export type PresetInfo = { label: string; hint: string; icon: ProjectIcon; color: ProjectColor; headings: string[] };

export const PRESET_INFO: Record<ProjectPreset, PresetInfo> = {
  character: {
    label: "Karakterler",
    hint: "Her karakter için bir sayfa: kimlik, görünüş, geçmiş",
    icon: "user",
    color: "rose",
    headings: ["Kimlik", "Görünüş", "Kişilik", "Arka plan", "İlişkiler"],
  },
  place: {
    label: "Yerler",
    hint: "Şehirler, evler, ülkeler: atmosfer ve tarih",
    icon: "pin",
    color: "teal",
    headings: ["Genel bakış", "Atmosfer", "Önemli yerler", "Kimler yaşıyor", "Tarihçe"],
  },
  event: {
    label: "Olaylar",
    hint: "Hikâyede olan biten: ne, ne zaman, kimlerle",
    icon: "flag",
    color: "amber",
    headings: ["Ne oldu", "Ne zaman", "Kimler vardı", "Sonuçları"],
  },
  item: {
    label: "Eşyalar",
    hint: "Silahlar, nesneler, kalıntılar: ne işe yarar, nereden geldi",
    icon: "gem",
    color: "violet",
    headings: ["Görünüş", "Ne işe yarar", "Kökeni", "Şimdi kimde"],
  },
  faction: {
    label: "Topluluklar",
    hint: "Krallıklar, loncalar, aileler: amaç, üyeler, dostlar ve düşmanlar",
    icon: "shield",
    color: "sky",
    headings: ["Amaç", "Üyeler", "Güç ve kaynaklar", "Dostlar ve düşmanlar"],
  },
  lore: {
    label: "Araştırma",
    hint: "Kaynaklar, sistemler, kurallar: yazarken bakacağın bilgiler",
    icon: "scroll",
    color: "lime",
    headings: ["Özet", "Ayrıntılar", "Kaynaklar"],
  },
  idea: {
    label: "Fikirler",
    hint: "Sonra bakmak için not düştüğün fikirler",
    icon: "lightbulb",
    color: "slate",
    headings: ["Fikir", "Neden önemli", "Sonraki adım"],
  },
};

export function isPreset(value: string | null | undefined): value is ProjectPreset {
  return !!value && (PROJECT_PRESETS as readonly string[]).includes(value);
}

const escapeHtml = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// The text a new document starts with: the kind's headings, each with an empty
// line under it to write in. `translate` is t().
export function templateHtml(preset: ProjectPreset, translate: (key: string) => string): string {
  return PRESET_INFO[preset].headings.map((heading) => `<h2>${escapeHtml(translate(heading))}</h2><p></p>`).join("");
}

// The kind a new document in this folder takes after: the folder's own, or the
// nearest one above it that has one.
export function presetOf(items: TreeItem[], folderId: string | null): ProjectPreset | null {
  const byId = new Map(items.map((item) => [item._id, item]));
  for (let at = folderId; at; at = byId.get(at)?.parentId ?? null) {
    const preset = byId.get(at)?.preset;
    if (isPreset(preset)) return preset;
  }
  return null;
}
