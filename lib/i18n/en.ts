import type { Entry } from "@/lib/translate";
import { COMMON } from "@/lib/i18n/common";
import { LANDING } from "@/lib/i18n/landing";
import { WRITING } from "@/lib/i18n/writing";
import { READER } from "@/lib/i18n/reader";
import { WORLD } from "@/lib/i18n/world";
import { ACCOUNT } from "@/lib/i18n/account";
import { SERVER } from "@/lib/i18n/server";
import { KINDS_EN } from "@/lib/i18n/kinds";
import { HELP_EN } from "@/lib/i18n/help";
import { SUPPORT } from "@/lib/i18n/support";
import { WISHLIST } from "@/lib/i18n/wishlist";
import { PLUS } from "@/lib/i18n/plus";
import { PROJECT_STYLE_EN } from "@/lib/i18n/projectStyle";
import { CHAPTERS } from "@/lib/i18n/chapters";
import { GROUPS } from "@/lib/i18n/groups";
import { GROUP_PAGES } from "@/lib/i18n/groupPages";
import { TYPO_REVIEW } from "@/lib/i18n/typoReview";
import { LISTS } from "@/lib/i18n/lists";
import { DISCOVER } from "@/lib/i18n/discover";
import { SEO } from "@/lib/i18n/seo";
import { RECOVERY } from "@/lib/i18n/recovery";
import { SHEETS } from "@/lib/i18n/sheets";

// English for every Turkish string of the interface, keyed by the Turkish.
export const EN: Record<string, Entry> = {
  ...COMMON,
  ...LANDING,
  ...WRITING,
  ...READER,
  ...WORLD,
  ...ACCOUNT,
  ...SERVER,
  ...KINDS_EN,
  ...HELP_EN,
  ...SUPPORT,
  ...WISHLIST,
  ...PLUS,
  ...PROJECT_STYLE_EN,
  ...CHAPTERS,
  ...GROUPS,
  ...GROUP_PAGES,
  ...TYPO_REVIEW,
  ...LISTS,
  ...DISCOVER,
  ...SEO,
  ...RECOVERY,
  ...SHEETS,
};
