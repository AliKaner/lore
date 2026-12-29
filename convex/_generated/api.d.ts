/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as access from "../access.js";
import type * as admin from "../admin.js";
import type * as auth from "../auth.js";
import type * as badges from "../badges.js";
import type * as beta from "../beta.js";
import type * as billing from "../billing.js";
import type * as boards from "../boards.js";
import type * as bookTags from "../bookTags.js";
import type * as bookmarkStyles from "../bookmarkStyles.js";
import type * as bookmarks from "../bookmarks.js";
import type * as books from "../books.js";
import type * as chapters from "../chapters.js";
import type * as characterClasses from "../characterClasses.js";
import type * as characterSheets from "../characterSheets.js";
import type * as classColors from "../classColors.js";
import type * as classics from "../classics.js";
import type * as classicsParse from "../classicsParse.js";
import type * as cleanup from "../cleanup.js";
import type * as contentFlags from "../contentFlags.js";
import type * as crons from "../crons.js";
import type * as desk from "../desk.js";
import type * as email from "../email.js";
import type * as entities from "../entities.js";
import type * as entityKinds from "../entityKinds.js";
import type * as events from "../events.js";
import type * as exports from "../exports.js";
import type * as family from "../family.js";
import type * as files from "../files.js";
import type * as follows from "../follows.js";
import type * as giftCodes from "../giftCodes.js";
import type * as goals from "../goals.js";
import type * as groups from "../groups.js";
import type * as http from "../http.js";
import type * as imageTypes from "../imageTypes.js";
import type * as importBook from "../importBook.js";
import type * as lib_bounded from "../lib/bounded.js";
import type * as lib_functions from "../lib/functions.js";
import type * as lib_secrets from "../lib/secrets.js";
import type * as lib_sessions from "../lib/sessions.js";
import type * as markColors from "../markColors.js";
import type * as members from "../members.js";
import type * as migrations from "../migrations.js";
import type * as notificationKinds from "../notificationKinds.js";
import type * as notifications from "../notifications.js";
import type * as petStages from "../petStages.js";
import type * as pets from "../pets.js";
import type * as planCards from "../planCards.js";
import type * as plus from "../plus.js";
import type * as popularity from "../popularity.js";
import type * as postits from "../postits.js";
import type * as projectRecords from "../projectRecords.js";
import type * as projectStyle from "../projectStyle.js";
import type * as projects from "../projects.js";
import type * as proposals from "../proposals.js";
import type * as quotes from "../quotes.js";
import type * as rateLimit from "../rateLimit.js";
import type * as reading from "../reading.js";
import type * as readingListLimits from "../readingListLimits.js";
import type * as readingLists from "../readingLists.js";
import type * as recovery from "../recovery.js";
import type * as replace from "../replace.js";
import type * as reports from "../reports.js";
import type * as roomChat from "../roomChat.js";
import type * as rooms from "../rooms.js";
import type * as search from "../search.js";
import type * as searchText from "../searchText.js";
import type * as seed from "../seed.js";
import type * as seo from "../seo.js";
import type * as shelfStyle from "../shelfStyle.js";
import type * as social from "../social.js";
import type * as stats from "../stats.js";
import type * as stripeSignature from "../stripeSignature.js";
import type * as support from "../support.js";
import type * as themes from "../themes.js";
import type * as typos from "../typos.js";
import type * as uploads from "../uploads.js";
import type * as userTitleKinds from "../userTitleKinds.js";
import type * as userTitles from "../userTitles.js";
import type * as users from "../users.js";
import type * as versions from "../versions.js";
import type * as wishlist from "../wishlist.js";
import type * as workLog from "../workLog.js";
import type * as workLogKinds from "../workLogKinds.js";
import type * as worldLinks from "../worldLinks.js";
import type * as worlds from "../worlds.js";
import type * as writingKinds from "../writingKinds.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  access: typeof access;
  admin: typeof admin;
  auth: typeof auth;
  badges: typeof badges;
  beta: typeof beta;
  billing: typeof billing;
  boards: typeof boards;
  bookTags: typeof bookTags;
  bookmarkStyles: typeof bookmarkStyles;
  bookmarks: typeof bookmarks;
  books: typeof books;
  chapters: typeof chapters;
  characterClasses: typeof characterClasses;
  characterSheets: typeof characterSheets;
  classColors: typeof classColors;
  classics: typeof classics;
  classicsParse: typeof classicsParse;
  cleanup: typeof cleanup;
  contentFlags: typeof contentFlags;
  crons: typeof crons;
  desk: typeof desk;
  email: typeof email;
  entities: typeof entities;
  entityKinds: typeof entityKinds;
  events: typeof events;
  exports: typeof exports;
  family: typeof family;
  files: typeof files;
  follows: typeof follows;
  giftCodes: typeof giftCodes;
  goals: typeof goals;
  groups: typeof groups;
  http: typeof http;
  imageTypes: typeof imageTypes;
  importBook: typeof importBook;
  "lib/bounded": typeof lib_bounded;
  "lib/functions": typeof lib_functions;
  "lib/secrets": typeof lib_secrets;
  "lib/sessions": typeof lib_sessions;
  markColors: typeof markColors;
  members: typeof members;
  migrations: typeof migrations;
  notificationKinds: typeof notificationKinds;
  notifications: typeof notifications;
  petStages: typeof petStages;
  pets: typeof pets;
  planCards: typeof planCards;
  plus: typeof plus;
  popularity: typeof popularity;
  postits: typeof postits;
  projectRecords: typeof projectRecords;
  projectStyle: typeof projectStyle;
  projects: typeof projects;
  proposals: typeof proposals;
  quotes: typeof quotes;
  rateLimit: typeof rateLimit;
  reading: typeof reading;
  readingListLimits: typeof readingListLimits;
  readingLists: typeof readingLists;
  recovery: typeof recovery;
  replace: typeof replace;
  reports: typeof reports;
  roomChat: typeof roomChat;
  rooms: typeof rooms;
  search: typeof search;
  searchText: typeof searchText;
  seed: typeof seed;
  seo: typeof seo;
  shelfStyle: typeof shelfStyle;
  social: typeof social;
  stats: typeof stats;
  stripeSignature: typeof stripeSignature;
  support: typeof support;
  themes: typeof themes;
  typos: typeof typos;
  uploads: typeof uploads;
  userTitleKinds: typeof userTitleKinds;
  userTitles: typeof userTitles;
  users: typeof users;
  versions: typeof versions;
  wishlist: typeof wishlist;
  workLog: typeof workLog;
  workLogKinds: typeof workLogKinds;
  worldLinks: typeof worldLinks;
  worlds: typeof worlds;
  writingKinds: typeof writingKinds;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  authUsername: import("@convex-dev/auth/components/username/_generated/component.js").ComponentApi<"authUsername">;
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
