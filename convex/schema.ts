import { bookmarkStyleValidator } from "./bookmarkStyles";
import { markColorValidator } from "./markColors";
import { petSpeciesValidator } from "./petStages";
import { workLogKindValidator } from "./workLogKinds";
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { notificationKind } from "./notificationKinds";
import { bookLanguageValidator, bookStatusValidator, genreValidator, writingKindValidator } from "./writingKinds";
import { entityKindValidator } from "./entityKinds";
import { projectRecordValidator } from "./projectStyle";
import { themeValidator } from "./themes";
import { shelfStyleValidator } from "./shelfStyle";
import { userTitleValidator } from "./userTitleKinds";

export default defineSchema({
  users: defineTable({
    bio: v.optional(v.string()),
    avatarStorageId: v.optional(v.id("_storage")),
    wallpaperStorageId: v.optional(v.id("_storage")),
    // The badges they chose to show on their profile (ids from badges.ts);
    // unset shows every earned one.
    featuredBadges: v.optional(v.array(v.string())),
    // The colour theme they picked; follows them to every device.
    theme: v.optional(themeValidator),
    // The look of their books and shelf (convex/shelfStyle.ts); others see it.
    shelfStyle: v.optional(shelfStyleValidator),
    // Daily goals (words written, minutes read) and the device's UTC offset
    // in minutes, so a day is the writer's own day.
    writingGoal: v.optional(v.number()),
    readingGoal: v.optional(v.number()),
    tzOffset: v.optional(v.number()),
    // Whether the people who follow them can see how many words they wrote
    // each day (never what). Unset means yes; false hides them from the
    // "who wrote how much" board. See follows.writingBoard.
    shareWriting: v.optional(v.boolean()),
    xp: v.number(),
    level: v.number(),
    // An account that stands for the author of public-domain books (no
    // sign-in): the classics on the shelf belong to it.
    classicAuthor: v.optional(v.string()),
    // Set when the account was deleted: the row stays, empty, so chapters
    // others continued from keep an author.
    deletedAt: v.optional(v.number()),
    // Can answer messages and set the status of wishes. Given from the
    // dashboard or CLI (convex/admin.ts), never from the app.
    isAdmin: v.optional(v.boolean()),
    // A copy of the username (which lives in the sign-in component) so the
    // search box can find people by it. Kept by users.mirrorUsername.
    username: v.optional(v.string()),
    // A made-up account from convex/seed.ts, so it can be taken away again.
    mock: v.optional(v.boolean()),
    // The language they chose for the site ("tr" | "en"); the e-mail we send
    // them is written in it. Kept by users.setLocale.
    locale: v.optional(v.union(v.literal("tr"), v.literal("en"))),
  })
    .index("by_classic_author", ["classicAuthor"])
    .searchIndex("search_username", { searchField: "username" }),

  books: defineTable({
    title: v.string(),
    description: v.optional(v.string()),
    coverStorageId: v.optional(v.id("_storage")),
    ownerId: v.id("users"),
    kind: v.optional(writingKindValidator),
    // A fiction flourish (book/story only); unset elsewhere.
    genre: v.optional(genreValidator),
    // Content markers: +18 and explicit ("smut", always also +18). Unset = no.
    adult: v.optional(v.boolean()),
    smut: v.optional(v.boolean()),
    // Unset on older writings: the writer's interface language stands in.
    language: v.optional(bookLanguageValidator),
    // A public-domain work brought in from an open library: who wrote it,
    // where it came from and under which terms. Anyone may branch from it.
    classic: v.optional(
      v.object({
        author: v.string(),
        year: v.optional(v.string()),
        source: v.string(),
        sourceUrl: v.string(),
        license: v.string(),
        // Where the cover picture comes from, when it isn't ours.
        coverCredit: v.optional(v.string()),
      }),
    ),
    visibility: v.union(v.literal("public"), v.literal("private")),
    rootChapterId: v.optional(v.id("chapters")),
    likeCount: v.number(),
    shareCount: v.number(),
    createdAt: v.number(),
    // The writer's desk, kept up to date by chapters.create/update/remove for
    // the owner's own chapters.
    wordCount: v.optional(v.number()),
    chapterCount: v.optional(v.number()),
    lastEditedAt: v.optional(v.number()),
    lastEditedChapterId: v.optional(v.id("chapters")),
    // In the trash: hidden from everyone but its owner, who can restore it
    // (to the visibility it had) until it is deleted for good.
    trashedAt: v.optional(v.number()),
    trashedVisibility: v.optional(v.union(v.literal("public"), v.literal("private"))),
    // The beta reader invitation link's secret, while the link is open.
    betaToken: v.optional(v.string()),
    // Whether the writer has finished it. Unset reads as "ongoing".
    status: v.optional(bookStatusValidator),
    // Discover's rankings, kept by convex/popularity.ts (see there for the
    // formulas). Never set on classics; trendScore only once something has happened.
    popScore: v.optional(v.number()),
    trendScore: v.optional(v.number()),
    lastPopAt: v.optional(v.number()),
  })
    .index("by_owner", ["ownerId"])
    .index("by_beta_token", ["betaToken"])
    .index("by_owner_and_edited", ["ownerId", "lastEditedAt"])
    .index("by_visibility", ["visibility"])
    .index("by_visibility_and_kind", ["visibility", "kind"])
    .index("by_visibility_and_genre", ["visibility", "genre"])
    .index("by_visibility_and_status", ["visibility", "status"])
    .index("by_visibility_and_pop", ["visibility", "popScore"])
    .index("by_visibility_and_trend", ["visibility", "trendScore"])
    .index("by_root_chapter", ["rootChapterId"])
    .index("by_classic_author", ["classic.author"])
    .searchIndex("search_title", { searchField: "title", filterFields: ["visibility", "ownerId"] }),

  // The inside of a "project" writing: folders and documents in a tree, kept
  // in the writer's own order. Documents link to one another with links that
  // point at `#doc-<id>` (see convex/projects.ts).
  projectItems: defineTable({
    bookId: v.id("books"),
    // The folder it sits in; unset at the top.
    parentId: v.optional(v.id("projectItems")),
    type: v.union(v.literal("folder"), v.literal("doc")),
    title: v.string(),
    // A document's text, as the editor's JSON. Empty for folders.
    content: v.string(),
    // The words of `content` for searching inside texts (convex/searchText.ts).
    searchText: v.optional(v.string()),
    order: v.number(),
    words: v.number(),
    // How the writer dressed it up (see convex/projectStyle.ts): a colour, an
    // icon, and for folders a kind (character, place…) that its new documents
    // start from.
    color: v.optional(v.string()),
    icon: v.optional(v.string()),
    preset: v.optional(v.string()),
    // A document that is a real record rather than text: a character, place,
    // creature… of the writer's world (entityId), or a timeline event
    // (eventId). The title mirrors the record's name; `recordKind` is kept
    // here so the tree can draw it without reading every record.
    recordKind: v.optional(projectRecordValidator),
    entityId: v.optional(v.id("entities")),
    eventId: v.optional(v.id("events")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_book", ["bookId"])
    .index("by_book_and_parent", ["bookId", "parentId"])
    .index("by_entity", ["entityId"])
    .index("by_event", ["eventId"])
    .searchIndex("search_text", { searchField: "searchText", filterFields: ["bookId"] }),

  // Which document links to which, kept from the links in their text, so a
  // document can list what points at it.
  projectLinks: defineTable({
    bookId: v.id("books"),
    fromId: v.id("projectItems"),
    toId: v.id("projectItems"),
  })
    .index("by_from", ["fromId"])
    .index("by_to", ["toId"])
    .index("by_book", ["bookId"]),

  // A larger setting that can contain several books. A writer can have many
  // worlds; books may belong to more than one when they share a setting.
  // Worlds nest: a world can sit inside another (a country inside a
  // continent, a continent inside a universe).
  worlds: defineTable({
    ownerId: v.id("users"),
    title: v.string(),
    description: v.optional(v.string()),
    parentWorldId: v.optional(v.id("worlds")),
    // Made on its own when this book was created without a world; it takes
    // the book's name until the writer renames it themselves.
    autoForBookId: v.optional(v.id("books")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_owner_and_updated", ["ownerId", "updatedAt"])
    .index("by_parent", ["parentWorldId"])
    .searchIndex("search_title", { searchField: "title", filterFields: ["ownerId"] }),

  bookWorlds: defineTable({
    worldId: v.id("worlds"),
    bookId: v.id("books"),
    createdAt: v.number(),
  })
    .index("by_world", ["worldId"])
    .index("by_book", ["bookId"])
    .index("by_world_and_book", ["worldId", "bookId"]),

  worldEntities: defineTable({
    worldId: v.id("worlds"),
    entityId: v.id("entities"),
    createdAt: v.number(),
  })
    .index("by_world", ["worldId"])
    .index("by_entity", ["entityId"])
    .index("by_world_and_entity", ["worldId", "entityId"]),

  chapters: defineTable({
    bookId: v.id("books"),
    parentChapterId: v.optional(v.id("chapters")),
    authorId: v.id("users"),
    title: v.string(),
    content: v.string(),
    order: v.number(),
    isCanonical: v.boolean(),
    status: v.union(v.literal("draft"), v.literal("published")),
    words: v.optional(v.number()),
    updatedAt: v.optional(v.number()),
    likeCount: v.number(),
    shareCount: v.number(),
    createdAt: v.number(),
    // When its readers and followers were told it is out (once).
    announcedAt: v.optional(v.number()),
    // A draft set to go out by itself at this time; opening a private
    // writing with it if asked.
    publishAt: v.optional(v.number()),
    publishOpensBook: v.optional(v.boolean()),
    // The words of `content` without markup, for searching inside texts
    // (convex/searchText.ts). Unset until the chapter is saved or
    // migrations:backfillSearchText reaches it.
    searchText: v.optional(v.string()),
    // The book's owner hid this branch (chapters.hideBranch): its author
    // can't publish it again until the owner lets it back.
    hiddenByOwner: v.optional(v.boolean()),
  })
    .index("by_book", ["bookId"])
    .index("by_book_and_parent", ["bookId", "parentChapterId"])
    .index("by_book_and_author", ["bookId", "authorId"])
    .index("by_book_and_hidden", ["bookId", "hiddenByOwner"])
    .index("by_author", ["authorId"])
    .index("by_author_and_status", ["authorId", "status"])
    .searchIndex("search_text", { searchField: "searchText", filterFields: ["bookId", "authorId", "status"] }),

  // What a writer did on one of their days (YYYY-MM-DD, their time zone):
  // net words written and seconds spent reading. See convex/goals.ts.
  dailyActivity: defineTable({
    userId: v.id("users"),
    day: v.string(),
    wordsWritten: v.number(),
    // Words gained by hour of the writer's day (24 slots), for "when do I
    // write". Unset on days before it was kept.
    hours: v.optional(v.array(v.number())),
    secondsRead: v.number(),
    lastReadAt: v.optional(v.number()),
  }).index("by_user_and_day", ["userId", "day"]),

  // Quick dated entries for work diaries: captures, meetings, completed work,
  // help received and learning kept next to the longer diary prose.
  workLogEntries: defineTable({
    bookId: v.id("books"),
    ownerId: v.id("users"),
    day: v.string(),
    kind: workLogKindValidator,
    title: v.string(),
    body: v.string(),
    // Tasks: finished or not.
    done: v.optional(v.boolean()),
    // Meetings: who was there. Training: who it was given to. Feedback: who said it.
    people: v.optional(v.string()),
    // Meetings: decisions. Training: how it went. Feedback: what to do about it.
    outcome: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_book_and_day", ["bookId", "day"])
    .index("by_owner_and_day", ["ownerId", "day"]),

  // Earlier states of a chapter, so a writer can go back. Written by
  // chapters.update before it overwrites the text.
  chapterVersions: defineTable({
    chapterId: v.id("chapters"),
    authorId: v.id("users"),
    title: v.string(),
    content: v.string(),
    words: v.number(),
    reason: v.union(v.literal("edit"), v.literal("publish")),
    createdAt: v.number(),
  }).index("by_chapter_and_time", ["chapterId", "createdAt"]),

  // Everything with a name in a writer's world: characters, places,
  // countries, races, weapons… The kind decides the form (convex/entityKinds.ts).
  entities: defineTable({
    kind: entityKindValidator,
    name: v.string(),
    summary: v.optional(v.string()),
    // Plain values of the kind's fields, by key.
    fields: v.record(v.string(), v.string()),
    // Fields the writer added themselves.
    custom: v.array(v.object({ label: v.string(), value: v.string() })),
    // The gallery (no slot; the first is the portrait) and pictures with a
    // purpose, like a country's map (slot = the field key).
    images: v.array(
      v.object({ storageId: v.id("_storage"), slot: v.optional(v.string()) }),
    ),
    creatorId: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
    // The writer's own class of character (convex/characterClasses.ts).
    classId: v.optional(v.id("characterClasses")),
  })
    .index("by_class", ["classId"])
    .index("by_creator_and_kind", ["creatorId", "kind"])
    .searchIndex("search_name", { searchField: "name", filterFields: ["creatorId"] }),

  characterClasses: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    // One of PROJECT_COLORS and PROJECT_ICONS.
    color: v.string(),
    icon: v.string(),
  }).index("by_owner", ["ownerId"]),

  // A book's own tags (lowercased, for matching), one row per tag so a tag
  // can be looked up by index instead of scanning every book's array.
  bookTags: defineTable({
    bookId: v.id("books"),
    tag: v.string(),
  })
    .index("by_book", ["bookId"])
    .index("by_tag", ["tag"]),

  // A writer's pet: it eats the words they write and grows (convex/pets.ts).
  pets: defineTable({
    ownerId: v.id("users"),
    species: petSpeciesValidator,
    name: v.string(),
    food: v.number(),
    fedAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_owner", ["ownerId"]),

  // The writer's side boards on the writing screen, one pair per writer and
  // writing: notes, checklists, pinned entities and pictures.
  boardItems: defineTable({
    ownerId: v.id("users"),
    bookId: v.id("books"),
    side: v.union(v.literal("left"), v.literal("right")),
    order: v.number(),
    kind: v.union(
      v.literal("note"),
      v.literal("checklist"),
      v.literal("entity"),
      v.literal("image"),
      // Live views: this writing's timeline, its corkboard, today's goal,
      // its chapter/branch graph, its pages at a glance.
      v.literal("timeline"),
      v.literal("plan"),
      v.literal("goal"),
      v.literal("branches"),
      v.literal("pages"),
      // A research link: title and address.
      v.literal("link"),
      // A name finder: favourited names only — names the writer generates
      // but never favourites are never sent to the server at all.
      v.literal("names"),
      // More live views: the character web, who is in this writing, the
      // world's timeline, and the writer's pet.
      v.literal("relations"),
      v.literal("cast"),
      v.literal("worldTimeline"),
      v.literal("pet"),
    ),
    title: v.optional(v.string()),
    text: v.optional(v.string()),
    items: v.optional(v.array(v.object({ text: v.string(), done: v.boolean() }))),
    names: v.optional(v.array(v.string())),
    entityId: v.optional(v.id("entities")),
    storageId: v.optional(v.id("_storage")),
    createdAt: v.number(),
  })
    .index("by_owner_and_book", ["ownerId", "bookId"])
    .index("by_book", ["bookId"])
    .index("by_entity", ["entityId"]),

  // A link field's value: from one entity to another, under the field's key.
  entityLinks: defineTable({
    creatorId: v.id("users"),
    fromId: v.id("entities"),
    role: v.string(),
    toId: v.id("entities"),
  })
    .index("by_from_and_role", ["fromId", "role"])
    .index("by_to", ["toId"]),

  // The writer's timeline: what happened when, who was there, and which
  // chapter tells it. Years are numbers (they may be negative or from an
  // invented calendar); the label says it in the world's own words.
  events: defineTable({
    creatorId: v.id("users"),
    bookId: v.optional(v.id("books")),
    worldId: v.optional(v.id("worlds")),
    chapterId: v.optional(v.id("chapters")),
    title: v.string(),
    description: v.optional(v.string()),
    year: v.optional(v.number()),
    dateLabel: v.optional(v.string()),
    // Order among events of the same year (or with no year).
    order: v.number(),
    createdAt: v.number(),
  })
    .index("by_creator_and_year", ["creatorId", "year"])
    .index("by_book", ["bookId"])
    .index("by_world", ["worldId"])
    .index("by_world_and_book", ["worldId", "bookId"])
    .index("by_chapter", ["chapterId"]),

  // The writing's corkboard: index cards for scenes and chapters, in the
  // writer's own order, each with a short synopsis and where it stands.
  planCards: defineTable({
    bookId: v.id("books"),
    title: v.string(),
    synopsis: v.optional(v.string()),
    color: v.union(v.literal("plain"), v.literal("caramel"), v.literal("sapphire"), v.literal("rose"), v.literal("sage")),
    status: v.union(v.literal("idea"), v.literal("writing"), v.literal("revise"), v.literal("done")),
    order: v.number(),
    chapterId: v.optional(v.id("chapters")),
    createdBy: v.id("users"),
    createdAt: v.number(),
  })
    .index("by_book_and_order", ["bookId", "order"])
    .index("by_chapter", ["chapterId"]),

  // People who write a writing together with its owner. A row with no
  // `status` is an accepted co-author (rows from before invitations); a
  // "pending" row is an invitation that gives no rights until the invitee
  // accepts it, and lapses 30 days after `addedAt` (convex/members.ts).
  bookMembers: defineTable({
    bookId: v.id("books"),
    userId: v.id("users"),
    addedAt: v.number(),
    status: v.optional(v.union(v.literal("pending"), v.literal("accepted"))),
  })
    .index("by_book", ["bookId"])
    .index("by_user", ["userId"])
    .index("by_book_and_user", ["bookId", "userId"]),

  // A suggested change to a chapter, like a pull request: its text, until
  // the chapter's author or the writing's owner merges or closes it.
  proposals: defineTable({
    bookId: v.id("books"),
    chapterId: v.id("chapters"),
    proposerId: v.id("users"),
    note: v.optional(v.string()),
    title: v.string(),
    content: v.string(),
    // The chapter text it was written against, to show what changed.
    baseContent: v.string(),
    status: v.union(v.literal("open"), v.literal("merged"), v.literal("closed")),
    createdAt: v.number(),
    decidedAt: v.optional(v.number()),
  })
    .index("by_chapter_and_status", ["chapterId", "status"])
    .index("by_book_and_status", ["bookId", "status"]),

  // Who or what took part in an event.
  eventEntities: defineTable({
    eventId: v.id("events"),
    entityId: v.id("entities"),
  })
    .index("by_event", ["eventId"])
    .index("by_entity", ["entityId"]),

  // Which writings an entity is part of; its name is highlighted there.
  bookEntities: defineTable({
    bookId: v.id("books"),
    entityId: v.id("entities"),
  })
    .index("by_book", ["bookId"])
    .index("by_book_and_entity", ["bookId", "entityId"])
    .index("by_entity", ["entityId"]),

  likes: defineTable({
    userId: v.id("users"),
    targetType: v.union(v.literal("book"), v.literal("chapter")),
    targetId: v.string(),
    createdAt: v.number(),
  })
    .index("by_target", ["targetType", "targetId"])
    .index("by_user_and_target", ["userId", "targetType", "targetId"]),

  // What reaches a writer: branches, comments, proposals, followers…
  // See convex/notifications.ts.
  notifications: defineTable({
    userId: v.id("users"),
    kind: notificationKind,
    actorId: v.id("users"),
    bookId: v.optional(v.id("books")),
    chapterId: v.optional(v.id("chapters")),
    groupId: v.optional(v.id("readingGroups")),
    read: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_and_read", ["userId", "read"])
    .index("by_actor", ["actorId"])
    .index("by_book", ["bookId"])
    .index("by_group", ["groupId"]),

  // People let into a writing before it opens, to read and leave notes.
  betaReaders: defineTable({
    bookId: v.id("books"),
    userId: v.id("users"),
    addedAt: v.number(),
  })
    .index("by_book", ["bookId"])
    .index("by_user", ["userId"])
    .index("by_book_and_user", ["bookId", "userId"]),

  // Reading groups: a few writers (2 to 12) who read each other's writings
  // to catch mistakes. The owner invites; see convex/groups.ts.
  readingGroups: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    description: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_owner", ["ownerId"]),

  // Someone's seat in a group, the owner's included. A "pending" row is an
  // invitation that gives no rights until accepted and lapses 30 days after
  // `addedAt`, as with co-authors (bookMembers).
  groupMembers: defineTable({
    groupId: v.id("readingGroups"),
    userId: v.id("users"),
    addedAt: v.number(),
    status: v.union(v.literal("pending"), v.literal("accepted")),
  })
    .index("by_group", ["groupId"])
    .index("by_user", ["userId"])
    .index("by_group_and_user", ["groupId", "userId"]),

  // A writing its owner has shared with a group: every accepted member
  // reads its published chapters, as a beta reader does (isGroupReader in
  // convex/access.ts).
  groupBooks: defineTable({
    groupId: v.id("readingGroups"),
    bookId: v.id("books"),
    sharedBy: v.id("users"),
    note: v.optional(v.string()),
    sharedAt: v.number(),
  })
    .index("by_group", ["groupId"])
    .index("by_book", ["bookId"])
    .index("by_group_and_book", ["groupId", "bookId"]),

  // A note on a passage: the quoted words (with a little of what precedes
  // them, to find the right place) and what the reader says about it. A
  // spelling suggestion from a reading-group reader is a note that also
  // carries the `suggestion` to put in the quote's place (`body` is then
  // the reader's optional comment); the writer's answer closes it
  // (`resolved`), and `outcome` says whether it was taken (convex/typos.ts).
  notes: defineTable({
    bookId: v.id("books"),
    chapterId: v.id("chapters"),
    userId: v.id("users"),
    quote: v.string(),
    before: v.string(),
    body: v.string(),
    suggestion: v.optional(v.string()),
    outcome: v.optional(v.union(v.literal("accepted"), v.literal("declined"))),
    resolved: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_chapter", ["chapterId"])
    .index("by_book", ["bookId"])
    .index("by_book_and_user_and_resolved", ["bookId", "userId", "resolved"])
    .index("by_book_and_resolved", ["bookId", "resolved"])
    .index("by_user", ["userId"]),

  // Where a reader left off in a chapter, by their own choice — not a note
  // for anyone else, just a private marker they can drop anywhere in the
  // text and come back to. One per reader per chapter; placing a new one
  // replaces the last.
  bookmarks: defineTable({
    bookId: v.id("books"),
    chapterId: v.id("chapters"),
    userId: v.id("users"),
    quote: v.string(),
    before: v.string(),
    // How the reader dressed it; unset on older bookmarks (the default look).
    style: v.optional(bookmarkStyleValidator),
    // A Plus member's own colour for it; unset keeps the look's colour.
    color: v.optional(markColorValidator),
    createdAt: v.number(),
  })
    .index("by_user_and_chapter", ["userId", "chapterId"])
    .index("by_user", ["userId"])
    .index("by_chapter", ["chapterId"]),

  // A saved excerpt: a reader underlined it while reading, so it's kept
  // ("Alıntılarım") and the underline reappears next time. Unlike a note or
  // post-it, there's no body text — just the words themselves.
  quotes: defineTable({
    bookId: v.id("books"),
    chapterId: v.id("chapters"),
    userId: v.id("users"),
    quote: v.string(),
    before: v.string(),
    color: v.optional(markColorValidator),
    createdAt: v.number(),
    // Set when its reader made it a public permalink (/quote/<id>, see
    // quotes.share and seo.publicQuote); a quote without it is never public.
    sharedAt: v.optional(v.number()),
  })
    .index("by_user", ["userId"])
    .index("by_user_and_chapter", ["userId", "chapterId"])
    .index("by_chapter", ["chapterId"]),

  // A reader's own sticky note on a passage: a colour, a short name (so it
  // means something at a glance) and, optionally, a few words. Capped per
  // reader across every writing (see convex/postits.ts).
  postits: defineTable({
    bookId: v.id("books"),
    chapterId: v.id("chapters"),
    userId: v.id("users"),
    quote: v.string(),
    before: v.string(),
    color: markColorValidator,
    name: v.string(),
    body: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_and_chapter", ["userId", "chapterId"])
    .index("by_chapter", ["chapterId"]),

  // A writer taking on the month: a word target for that calendar month
  // ("2026-11"), counted from their daily writing.
  challenges: defineTable({
    userId: v.id("users"),
    month: v.string(),
    target: v.number(),
    joinedAt: v.number(),
  })
    .index("by_user_and_month", ["userId", "month"])
    .index("by_month", ["month"]),

  // Titles beside a writer's name (admin, beta tester, …), given by hand
  // from the dashboard; see userTitles.ts.
  userTitles: defineTable({
    userId: v.id("users"),
    title: userTitleValidator,
    grantedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_and_title", ["userId", "title"]),

  // Who follows whom.
  follows: defineTable({
    followerId: v.id("users"),
    followeeId: v.id("users"),
    createdAt: v.number(),
  })
    .index("by_follower", ["followerId"])
    .index("by_followee", ["followeeId"])
    .index("by_pair", ["followerId", "followeeId"]),

  comments: defineTable({
    userId: v.id("users"),
    targetType: v.union(v.literal("book"), v.literal("chapter")),
    targetId: v.string(),
    content: v.string(),
    // A question asked at a chapter where the story splits; kept apart from
    // the ordinary comments under it.
    kind: v.optional(v.literal("question")),
    createdAt: v.number(),
  })
    .index("by_target", ["targetType", "targetId"])
    .index("by_user", ["userId"]),

  favorites: defineTable({
    userId: v.id("users"),
    targetType: v.union(v.literal("book"), v.literal("entity")),
    targetId: v.string(),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_user_and_target", ["userId", "targetType", "targetId"])
    .index("by_target", ["targetType", "targetId"]),

  // A reader's named list of writings, public (anyone with the link) or
  // private. `bookCount` counts every row in readingListBooks, including
  // writings a viewer can no longer see.
  readingLists: defineTable({
    ownerId: v.id("users"),
    title: v.string(),
    description: v.optional(v.string()),
    visibility: v.union(v.literal("public"), v.literal("private")),
    createdAt: v.number(),
    updatedAt: v.number(),
    bookCount: v.number(),
  }).index("by_owner", ["ownerId"]),

  readingListBooks: defineTable({
    listId: v.id("readingLists"),
    bookId: v.id("books"),
    addedAt: v.number(),
    order: v.number(),
  })
    .index("by_list_and_order", ["listId", "order"])
    .index("by_list_and_book", ["listId", "bookId"])
    .index("by_book", ["bookId"]),

  shares: defineTable({
    userId: v.id("users"),
    targetType: v.union(v.literal("book"), v.literal("chapter")),
    targetId: v.string(),
    createdAt: v.number(),
  })
    .index("by_target", ["targetType", "targetId"])
    .index("by_user", ["userId"])
    .index("by_user_and_target", ["userId", "targetType", "targetId"]),

  chapterReads: defineTable({
    userId: v.id("users"),
    bookId: v.id("books"),
    chapterId: v.id("chapters"),
    createdAt: v.number(),
  })
    .index("by_user_and_chapter", ["userId", "chapterId"])
    .index("by_user", ["userId"])
    .index("by_user_and_book", ["userId", "bookId"])
    .index("by_chapter", ["chapterId"])
    .index("by_book", ["bookId"]),

  // A shared "write together" room: up to 5 people writing side by side
  // (each their own book/chapter — nobody reads anybody else's words),
  // joined with a short code. See convex/rooms.ts.
  writingRooms: defineTable({
    code: v.string(),
    ownerId: v.id("users"),
    createdAt: v.number(),
    visibility: v.optional(v.union(v.literal("private"), v.literal("public"))),
    passwordHash: v.optional(v.string()),
    // Per-room random salt (hex). Rooms made before salting have none and keep
    // a plain SHA-256 `passwordHash` until their next successful join.
    passwordSalt: v.optional(v.string()),
  })
    .index("by_code", ["code"])
    .index("by_visibility", ["visibility", "createdAt"]),

  // One room member's live progress: their word count when they joined
  // (so progress is words - startWords) and the last count and time they
  // reported. A user is in at most one room at a time.
  roomMembers: defineTable({
    roomId: v.id("writingRooms"),
    userId: v.id("users"),
    joinedAt: v.number(),
    startWords: v.number(),
    words: v.number(),
    lastSeenAt: v.number(),
    // When their count last changed. Unset on seats taken before it was kept.
    wroteAt: v.optional(v.number()),
  })
    .index("by_room", ["roomId"])
    .index("by_user", ["userId"]),

  // A room's chat: short texts and one-tap emoji between its members. Only
  // the newest 100 per room are kept, and all go when the room does. See
  // convex/rooms.ts.
  roomMessages: defineTable({
    roomId: v.id("writingRooms"),
    userId: v.id("users"),
    kind: v.union(v.literal("text"), v.literal("emoji")),
    body: v.string(),
    createdAt: v.number(),
  })
    .index("by_room_and_time", ["roomId", "createdAt"])
    .index("by_user", ["userId"]),

  reports: defineTable({
    reporterId: v.id("users"),
    targetType: v.union(v.literal("book"), v.literal("chapter"), v.literal("comment")),
    targetId: v.string(),
    reason: v.string(),
    status: v.union(v.literal("open"), v.literal("resolved")),
    createdAt: v.number(),
    // The writing the target belongs to, so its owner's reports are found by
    // index. Reports made before this was kept have none.
    bookId: v.optional(v.id("books")),
  })
    .index("by_status", ["status"])
    .index("by_book_and_status", ["bookId", "status"])
    .index("by_target", ["targetType", "targetId"])
    .index("by_reporter", ["reporterId"]),

  // Booktions Plus. One row per member: where it came from (Stripe or a
  // grant from an admin), and the state Stripe last told us. Whether a
  // member has Plus is decided by `status` alone (see convex/plus.ts); the
  // webhook and a scheduled expiry keep it current.
  memberships: defineTable({
    userId: v.id("users"),
    status: v.union(
      v.literal("active"),
      v.literal("trialing"),
      v.literal("past_due"),
      v.literal("canceled"),
      v.literal("granted"),
    ),
    provider: v.union(v.literal("stripe"), v.literal("admin")),
    interval: v.optional(v.union(v.literal("month"), v.literal("year"))),
    stripeCustomerId: v.optional(v.string()),
    stripeSubscriptionId: v.optional(v.string()),
    currentPeriodEnd: v.optional(v.number()),
    cancelAtPeriodEnd: v.optional(v.boolean()),
    // The timestamp (ms, from Stripe's event.created) of the newest Stripe
    // event applied to this row; older events are ignored.
    lastEventAt: v.optional(v.number()),
    // What Stripe says about a subscription behind an admin grant, kept
    // aside so the grant is not overwritten and takes over when it ends.
    stripeState: v.optional(
      v.object({
        status: v.union(v.literal("active"), v.literal("trialing"), v.literal("past_due"), v.literal("canceled")),
        interval: v.optional(v.union(v.literal("month"), v.literal("year"))),
        currentPeriodEnd: v.optional(v.number()),
        cancelAtPeriodEnd: v.optional(v.boolean()),
      }),
    ),
    // When the member saw the "you have Plus" card (components/PlusWelcome).
    welcomedAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_stripe_customer", ["stripeCustomerId"])
    .index("by_stripe_subscription", ["stripeSubscriptionId"]),

  // Gift codes for Booktions Plus (convex/giftCodes.ts). `code` is kept
  // upper-case with no dashes or spaces; `days` is how long Plus lasts from the
  // day it is redeemed (none: no end); `maxUses` people may each use it once.
  giftCodes: defineTable({
    code: v.string(),
    days: v.optional(v.number()),
    maxUses: v.number(),
    uses: v.number(),
    note: v.optional(v.string()),
    // The last moment the code can still be redeemed.
    validUntil: v.optional(v.number()),
    disabledAt: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_code", ["code"]),

  // Who redeemed which gift code, so nobody uses one twice.
  giftRedemptions: defineTable({
    codeId: v.id("giftCodes"),
    userId: v.id("users"),
    redeemedAt: v.number(),
  }).index("by_code_and_user", ["codeId", "userId"]),

  // Stripe webhook event ids already applied (see plus.applySubscription), so
  // a redelivered event does nothing. Old rows are pruned as new ones arrive.
  stripeEvents: defineTable({
    eventId: v.string(),
  }).index("by_event", ["eventId"]),

  // The one row caching what the plans cost in Stripe (billing.plans), so a
  // public page load doesn't call Stripe every time.
  planPrices: defineTable({
    month: v.union(v.object({ amount: v.number(), currency: v.string() }), v.null()),
    year: v.union(v.object({ amount: v.number(), currency: v.string() }), v.null()),
    fetchedAt: v.number(),
    claimedAt: v.number(),
  }),

  // Direct messages between a writer and the admins: one thread per writer
  // (convex/support.ts).
  supportThreads: defineTable({
    userId: v.id("users"),
    status: v.union(v.literal("open"), v.literal("closed")),
    lastMessageAt: v.number(),
    lastMessagePreview: v.string(),
    // Messages the other side hasn't read.
    unreadForAdmin: v.number(),
    unreadForUser: v.number(),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_status_and_last", ["status", "lastMessageAt"]),

  supportMessages: defineTable({
    threadId: v.id("supportThreads"),
    authorId: v.id("users"),
    fromAdmin: v.boolean(),
    body: v.string(),
    createdAt: v.number(),
  }).index("by_thread", ["threadId"]),

  // The wish list: requests from writers, voted on like a forum
  // (convex/wishlist.ts). The most voted open request is the next to build.
  wishPosts: defineTable({
    authorId: v.id("users"),
    title: v.string(),
    body: v.string(),
    category: v.union(v.literal("feature"), v.literal("improvement"), v.literal("writing"), v.literal("other")),
    status: v.union(
      v.literal("open"),
      v.literal("planned"),
      v.literal("building"),
      v.literal("done"),
      v.literal("declined"),
    ),
    voteCount: v.number(),
    commentCount: v.number(),
    createdAt: v.number(),
  })
    .index("by_votes", ["voteCount"])
    .index("by_status_and_votes", ["status", "voteCount"])
    .index("by_author", ["authorId"]),

  wishVotes: defineTable({
    postId: v.id("wishPosts"),
    userId: v.id("users"),
    createdAt: v.number(),
  })
    .index("by_post_and_user", ["postId", "userId"])
    .index("by_user", ["userId"]),

  wishComments: defineTable({
    postId: v.id("wishPosts"),
    authorId: v.id("users"),
    body: v.string(),
    createdAt: v.number(),
  })
    .index("by_post", ["postId"])
    .index("by_author", ["authorId"]),

  // Who uploaded a stored file, so a storage id seen in a public record
  // can't be claimed (and then deleted) by someone else. A row is made when
  // the uploader registers the file (files.registerUpload) or first attaches
  // it; `claimed` is set once a record points at it. Unclaimed rows and
  // files without a row are swept after a day (uploads.sweepUploads).
  uploads: defineTable({
    storageId: v.id("_storage"),
    userId: v.id("users"),
    createdAt: v.number(),
    claimed: v.boolean(),
    contentType: v.optional(v.string()),
    size: v.optional(v.number()),
  })
    .index("by_storage", ["storageId"])
    .index("by_user", ["userId"])
    .index("by_user_and_claimed", ["userId", "claimed"])
    .index("by_claimed_and_created", ["claimed", "createdAt"]),

  // Account recovery (convex/recovery.ts). A row exists only for a VERIFIED
  // address, so an address nobody has proved is never usable for a reset. One
  // per account, and an address belongs to one account: `emailLower` (trimmed,
  // lower case) is looked up before every write, and Convex serialises the
  // writes that would race.
  recoveryEmails: defineTable({
    userId: v.id("users"),
    emailLower: v.string(),
    verifiedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_email", ["emailLower"]),

  // One-time secrets sent by e-mail: the code that verifies a recovery address
  // and the token in a password-reset link. Only an HMAC of the secret is
  // kept (convex/lib/secrets.ts); a row is deleted when it is used, replaced
  // or swept after it expired.
  emailTokens: defineTable({
    purpose: v.union(v.literal("verify-email"), v.literal("password-reset")),
    userId: v.id("users"),
    // Where it was sent: the address being verified, or the verified address
    // of the account.
    emailLower: v.string(),
    tokenHash: v.string(),
    expiresAt: v.number(),
  })
    .index("by_hash", ["tokenHash"])
    .index("by_user_and_purpose", ["userId", "purpose"])
    .index("by_email_and_purpose", ["emailLower", "purpose"])
    .index("by_expires", ["expiresAt"]),

  // The one-time recovery codes of an account (at most eight), kept as HMACs.
  // A code that has been used is deleted.
  recoveryCodes: defineTable({
    userId: v.id("users"),
    codeHash: v.string(),
    createdAt: v.number(),
  }).index("by_user", ["userId"]),

  // Mail written instead of sent, when no e-mail provider is configured (local
  // development, tests). Capped; readable only through an internal query, or
  // the guarded dev query of convex/email.ts when EMAIL_DEV_OUTBOX=1.
  emailOutbox: defineTable({
    to: v.string(),
    template: v.string(),
    subject: v.string(),
    body: v.string(),
    createdAt: v.number(),
  }).index("by_to_and_created", ["to", "createdAt"]),
});
