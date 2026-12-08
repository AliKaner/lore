// Booktions' shapes and spacing, in one place.
//
// SHAPES — each has a job, so you can tell what a thing does by its outline:
//   rounded-lg   every control: buttons, fields, selects, filters, tabs and
//                icon buttons share one corner, so they sit together.
//   rounded-md   the highlight inside a segmented control.
//   rounded-full status chips, tags and dots: things you read, not press.
//   rounded-2xl  a surface: cards, panels, dialogs and menus.
//
// HEIGHTS — two sizes, and a row of controls uses one of them:
//   md  40px (h-10)  buttons, fields, selects, segments. The default.
//   sm  32px (h-8)   dense rows and toolbars: buttonSmall, pills, small
//                    segments, select data-size="sm".
//
// SPACING — a 4px rhythm. Controls sit 8–12px apart (gap-2 / gap-3); groups
// of controls 20–24px apart; sections 48–64px apart. A row of controls never
// wraps by accident: it either fits on one line (`row`), or is told how to
// break (`rowWrap`), or scrolls sideways (`rowScroll`).

const press = "transition-[background-color,border-color,color,box-shadow,transform] duration-150 active:scale-[0.97]";

// ----- Commands -----
4:
// Icon beside a label: a 16px icon, an 8px gap, and the leading icon nudged
// out 2px so the padding looks even around the pair. An icon alone is centred.
const command = `inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium [&>svg]:size-4 [&>svg]:shrink-0 [&>svg:first-child:not(:last-child)]:-ml-0.5 [&>svg:last-child:not(:first-child)]:-mr-0.5 disabled:pointer-events-none disabled:opacity-50 ${press}`;
5:
export const buttonSmall = "!h-8 !px-3.5 !gap-1.5 [&>svg]:!size-3.5";
6:
export const pillSmall = "!h-8 !px-3 !text-xs [&>svg]:!size-3";

// ----- Choices -----
// Icon beside a label: 14px icon, 6px gap, nudged toward the edge.
export const pillBase = `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 h-8 text-sm [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg:first-child:not(:last-child)]:-ml-0.5 ${press}`;
7:
export const iconButton = `inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-accent-soft/60 hover:text-foreground [&>svg]:size-[1.125rem] ${press}`;

export const buttonPrimary = `${command} h-10 bg-accent px-5 text-accent-contrast shadow-[0_8px_20px_-12px_rgba(38,66,139,0.8)] hover:bg-accent-hover hover:shadow-[0_10px_24px_-12px_rgba(38,66,139,0.9)]`;

export const buttonSecondary = `${command} h-10 border border-border bg-surface px-5 text-foreground hover:border-border-hover hover:bg-accent-soft/40`;

// A command that shouldn't shout: sits quietly until pointed at.
export const buttonQuiet = `${command} h-10 px-4 text-muted hover:bg-accent-soft/50 hover:text-foreground`;

export const buttonDanger = `${command} h-10 border border-red-300 px-5 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40`;

// The smaller sizes, for toolbars and dense rows.
4:
// Icon beside a label: a 16px icon, an 8px gap, and the leading icon nudged
// out 2px so the padding looks even around the pair. An icon alone is centred.
const command = `inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium [&>svg]:size-4 [&>svg]:shrink-0 [&>svg:first-child:not(:last-child)]:-ml-0.5 [&>svg:last-child:not(:first-child)]:-mr-0.5 disabled:pointer-events-none disabled:opacity-50 ${press}`;
5:
export const buttonSmall = "!h-8 !px-3.5 !gap-1.5 [&>svg]:!size-3.5";
6:
export const pillSmall = "!h-8 !px-3 !text-xs [&>svg]:!size-3";

// ----- Choices -----
// Icon beside a label: 14px icon, 6px gap, nudged toward the edge.
export const pillBase = `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 h-8 text-sm [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg:first-child:not(:last-child)]:-ml-0.5 ${press}`;
7:
export const iconButton = `inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-accent-soft/60 hover:text-foreground [&>svg]:size-[1.125rem] ${press}`;

export const buttonLink =
  "text-sm text-muted underline underline-offset-4 decoration-border-hover hover:text-foreground hover:decoration-current";

// A confirmed, irreversible command (delete for good): solid red.
export const buttonDangerSolid = `${command} h-10 bg-red-700 px-5 text-white shadow-none hover:bg-red-800`;

// A smaller pill, for tags and quick links.
4:
// Icon beside a label: a 16px icon, an 8px gap, and the leading icon nudged
// out 2px so the padding looks even around the pair. An icon alone is centred.
const command = `inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium [&>svg]:size-4 [&>svg]:shrink-0 [&>svg:first-child:not(:last-child)]:-ml-0.5 [&>svg:last-child:not(:first-child)]:-mr-0.5 disabled:pointer-events-none disabled:opacity-50 ${press}`;
5:
export const buttonSmall = "!h-8 !px-3.5 !gap-1.5 [&>svg]:!size-3.5";
6:
export const pillSmall = "!h-8 !px-3 !text-xs [&>svg]:!size-3";

// ----- Choices -----
// Icon beside a label: 14px icon, 6px gap, nudged toward the edge.
export const pillBase = `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 h-8 text-sm [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg:first-child:not(:last-child)]:-ml-0.5 ${press}`;
7:
export const iconButton = `inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-accent-soft/60 hover:text-foreground [&>svg]:size-[1.125rem] ${press}`;
export const pillInactive = `${pillBase} border-border text-foreground hover:border-border-hover hover:bg-accent-soft/40`;
export const pillActive = `${pillBase} border-accent bg-accent-soft/60 text-foreground`;

// A round icon-only button.
4:
// Icon beside a label: a 16px icon, an 8px gap, and the leading icon nudged
// out 2px so the padding looks even around the pair. An icon alone is centred.
const command = `inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium [&>svg]:size-4 [&>svg]:shrink-0 [&>svg:first-child:not(:last-child)]:-ml-0.5 [&>svg:last-child:not(:first-child)]:-mr-0.5 disabled:pointer-events-none disabled:opacity-50 ${press}`;
5:
export const buttonSmall = "!h-8 !px-3.5 !gap-1.5 [&>svg]:!size-3.5";
6:
export const pillSmall = "!h-8 !px-3 !text-xs [&>svg]:!size-3";

// ----- Choices -----
// Icon beside a label: 14px icon, 6px gap, nudged toward the edge.
export const pillBase = `inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-3.5 h-8 text-sm [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg:first-child:not(:last-child)]:-ml-0.5 ${press}`;
7:
export const iconButton = `inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-accent-soft/60 hover:text-foreground [&>svg]:size-[1.125rem] ${press}`;

// ----- Fields and surfaces -----
export const inputBase =
  "min-h-10 w-full rounded-lg border border-border bg-surface px-3.5 py-2 text-sm outline-none transition-colors hover:border-border-hover focus:border-accent";

export const card = "rounded-2xl border border-border bg-surface p-5";
export const cardHover = `${card} lift hover:border-border-hover`;
export const cardList = "flex flex-col gap-3";

// ----- Rows of controls -----
// One line, never wrapping.
export const row = "flex items-center gap-2.5";
// Wrapping on purpose: the gaps stay even when a control drops a line.
export const rowWrap = "flex flex-wrap items-center gap-x-2.5 gap-y-2.5";
// More controls than room: scrolls sideways instead of breaking, with the
// scrollbar out of sight.
export const rowScroll = "flex items-center gap-2.5 overflow-x-auto [scrollbar-width:none] [&>*]:shrink-0";

// ----- Page rhythm -----
export const pageShell = "mx-auto w-full max-w-5xl px-4 sm:px-6";
export const sectionGap = "mt-12 sm:mt-16";
export const groupGap = "mt-6 sm:mt-8";
