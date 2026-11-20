// Diaper changes. This file is the ONE definition of what counts as a diaper change; Today, the day summaries and
// the later analytics all use it. Pure, so the server actions, client components and `npm test` share it.

export const DIAPER_CHANGE_KIND = "diaper_change";

/** Only these log kinds can carry the "changed diaper" tag. */
export const DIAPER_TAGGABLE_KINDS = ["pee", "poop"] as const;
export type DiaperTaggableKind = (typeof DIAPER_TAGGABLE_KINDS)[number];

export const isDiaperTaggable = (kind: string | null | undefined): kind is DiaperTaggableKind =>
  kind != null && (DIAPER_TAGGABLE_KINDS as readonly string[]).includes(kind);

/** The fields of a quick_logs row that decide whether it is a diaper change. */
export interface DiaperLoggable { kind: string; diaper_changed?: boolean | null }

/**
 * A diaper change is a pee or poop log tagged "changed diaper", or a dry change (kind diaper_change).
 * An untagged pee or poop is not a change, and the tag on any other kind is ignored.
 */
export const isDiaperChange = (log: DiaperLoggable): boolean =>
  log.kind === DIAPER_CHANGE_KIND || (isDiaperTaggable(log.kind) && log.diaper_changed === true);

/** How many diaper changes are in a set of logs (for a day, a week, or any analytics window). */
export const countDiaperChanges = (logs: readonly DiaperLoggable[]): number => logs.filter(isDiaperChange).length;

/** The newest diaper change among the logs, or null. Times compare as instants, so timezone offsets don't matter. */
export function lastDiaperChange<T extends DiaperLoggable & { logged_at: string }>(logs: readonly T[]): T | null {
  let latest: T | null = null;
  for (const log of logs) {
    if (!isDiaperChange(log)) continue;
    if (latest === null || new Date(log.logged_at).getTime() > new Date(latest.logged_at).getTime()) latest = log;
  }
  return latest;
}

/** The same definition as a PostgREST or() filter, for queries that fetch only the matching rows. */
export const DIAPER_CHANGE_OR_FILTER =
  `kind.eq.${DIAPER_CHANGE_KIND},and(kind.in.(${DIAPER_TAGGABLE_KINDS.join(",")}),diaper_changed.eq.true)`;

// ---- Quick logging ----

/** Kinds that log in one tap (milk opens its own sheet). Each posts straight to addQuickLog. */
export const ONE_TAP_KINDS = ["pee", "poop", "feed", DIAPER_CHANGE_KIND] as const;
export type OneTapKind = (typeof ONE_TAP_KINDS)[number];

export const isOneTapKind = (kind: string | null | undefined): kind is OneTapKind =>
  kind != null && (ONE_TAP_KINDS as readonly string[]).includes(kind);

// ---- Form parsing used by the server actions (kept here so it can be tested without Next or a database) ----

type FormGet = (name: string) => string | null;

export const NOT_TAGGABLE_MESSAGE = "Only pee and poop logs can be tagged as a diaper change.";

/** The one-tap chip's request: which log, and the value to set. */
export function parseDiaperToggle(get: FormGet): { id: string; value: boolean } {
  const id = get("id");
  if (!id) throw new Error("Missing log id.");
  const value = get("value");
  if (value !== "true" && value !== "false") throw new Error("Invalid diaper change value.");
  return { id, value: value === "true" };
}

/**
 * The edit sheet's tag. Only pee and poop rows render the toggle, and they also send `diaper_field`, so an
 * unchecked box (which browsers don't submit) is told apart from a row that has no toggle at all.
 * Returns undefined when the row has no toggle, so the column is left alone.
 */
export function diaperChangedFromEditForm(get: FormGet): boolean | undefined {
  if (get("diaper_field") !== "1") return undefined;
  return get("diaper_changed") === "on";
}
