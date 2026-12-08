import type { UserTitle } from "@/convex/userTitleKinds";

// How each title reads beside a name. `label` is a t() key (the English is in
// lib/i18n/account.ts); `tone` picks the pill's colours from the theme.
export const USER_TITLE_INFO: Record<UserTitle, { label: string; hint: string; tone: string }> = {
  admin: {
    label: "Yönetici",
    hint: "Booktions'ı yöneten ekipten",
    tone: "bg-accent text-accent-contrast",
  },
  moderator: {
    label: "Moderatör",
    hint: "Topluluğu gözeten ekipten",
    tone: "bg-sapphire/15 text-sapphire",
  },
  founder: {
    label: "Kurucu",
    hint: "Booktions'ı kuranlardan",
    tone: "bg-caramel text-ink",
  },
  editor: {
    label: "Editör",
    hint: "Yazılara göz atan editör",
    tone: "bg-accent-soft text-accent",
  },
  betaTester: {
    label: "Beta tester",
    hint: "Booktions'ı herkesten önce deneyenlerden",
    tone: "bg-caramel-soft text-foreground",
  },
  translator: {
    label: "Çevirmen",
    hint: "Booktions'u başka dillere taşıyan",
    tone: "bg-accent-soft text-accent",
  },
  supporter: {
    label: "Destekçi",
    hint: "Booktions'a destek olan",
    tone: "bg-caramel-soft text-foreground",
  },
  vip: {
    label: "VIP",
    hint: "Booktions'ın özel konuğu",
    tone: "bg-ink text-[#f6d58f] shadow-[inset_0_0_0_1px_rgba(227,175,100,0.55)]",
  },
};
