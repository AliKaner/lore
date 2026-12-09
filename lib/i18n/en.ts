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
};
