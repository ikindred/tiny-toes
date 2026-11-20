// The log dialog's rules, pure so the server actions, the dialog and `npm test` share them: what a save sends, what a
// cancel leaves behind (nothing), when photos upload (only on Save), and the double-submit guard.
import { isDiaperTaggable } from "./diaper.ts";
import { assertNotFuture } from "./milk-time.ts";
import { formatSleepDuration, localInputToDate } from "./sleep.ts";

/** What the UI can create with a quick-log row. The legacy standalone "diaper_change" is deliberately not here. */
export const CREATE_KINDS = ["pee", "poop", "feed"] as const;
export type CreateKind = (typeof CREATE_KINDS)[number];
export const isCreateKind = (value: string | null | undefined): value is CreateKind =>
  value != null && (CREATE_KINDS as readonly string[]).includes(value);

/** Every tile in Log now. Sleep is "sleep" (Start sleep or Wake up, decided by whether a session is open). */
export type DialogKind = CreateKind | "milk" | "sleep";
/** The Log now tiles, in display order: three on the first row, two on the second. */
export const TILE_KINDS: readonly DialogKind[] = ["pee", "poop", "sleep", "feed", "milk"];
/** Existing legacy diaper_change rows still open in the dialog (to edit or delete), though none can be created. */
export type EditKind = DialogKind | "diaper_change";

// ---- Server: what a create saves ----

export interface QuickLogCreateInput {
  kind: string | null; loggedAtLocal: string | null; note: string | null; isDiaperChanged: boolean;
  photoPaths: readonly string[]; now: Date; utcOffset: string;
}

/**
 * The row a create inserts. Time defaults to `now` (read on the server), a typed time must not be in the future,
 * and the "changed diaper" tag only exists on pee and poop. Throws a readable message; nothing is written before this.
 */
export function planQuickLogCreate(input: QuickLogCreateInput): { row: Record<string, unknown>; at: Date } {
  if (!isCreateKind(input.kind)) throw new Error("Invalid log type.");
  const at = input.loggedAtLocal ? localInputToDate(input.loggedAtLocal, input.utcOffset) : input.now;
  assertNotFuture(at, input.now);
  return {
    at,
    row: {
      kind: input.kind, logged_at: at.toISOString(), note: input.note, photo_paths: [...input.photoPaths],
      ...(isDiaperTaggable(input.kind) ? { diaper_changed: input.isDiaperChanged } : {}),
    },
  };
}

// ---- Client: what Save sends ----

export interface LogFormState {
  kind: EditKind;
  /** datetime-local value; the "Now" chip leaves it untouched */
  loggedAt: string;
  isTimeEdited: boolean;
  note: string;
  isDiaperChanged: boolean;
}

/** Kinds whose action needs a time even when the chip was left on "Now" (a milk batch always records when it was pumped). */
const ALWAYS_SENDS_TIME: readonly EditKind[] = ["milk"];

/**
 * The core fields of a create. Defaults are omitted so "Save as is" sends only what matters: the server fills in now,
 * no note, no photos, no tag. Extra fields (milk choice, milk type) come from the form itself.
 */
export function buildCreateFields(state: LogFormState, photoPaths: readonly string[]): Record<string, string> {
  const fields: Record<string, string> = {};
  if (state.isTimeEdited || ALWAYS_SENDS_TIME.includes(state.kind)) fields.logged_at = state.loggedAt;
  if (state.note.trim()) fields.note = state.note.trim();
  if (photoPaths.length) fields.photos = JSON.stringify(photoPaths);
  if (isDiaperTaggable(state.kind) && state.isDiaperChanged) fields.diaper_changed = "1";
  return fields;
}

/** An edit always sends the time, note and tag, so clearing a note or untagging works. */
export function buildEditFields(
  id: string, state: LogFormState, photos: { added: readonly string[]; removed: readonly string[] }, returnTo: string,
): Record<string, string> {
  return {
    id, return_to: returnTo, logged_at: state.loggedAt, note: state.note,
    removed: JSON.stringify(photos.removed), photos: JSON.stringify(photos.added),
    ...(isDiaperTaggable(state.kind) ? { diaper_field: "1", ...(state.isDiaperChanged ? { diaper_changed: "on" } : {}) } : {}),
  };
}

/** The dialog's starting state for an existing row; `buildEditFields` of it reproduces the row unchanged. */
export function editStateOf(
  row: { kind: string; logged_at: string; note: string | null; diaper_changed?: boolean | null },
  toLocalInput: (iso: string) => string,
): LogFormState {
  return {
    kind: row.kind as EditKind, loggedAt: toLocalInput(row.logged_at), isTimeEdited: true,
    note: row.note ?? "", isDiaperChanged: Boolean(row.diaper_changed),
  };
}

/** Start sleep or Wake up: the open session's id when waking, and a time only when the chip was changed. */
export function buildSleepFields(openId: string | null, loggedAt: string, isTimeEdited: boolean): Record<string, string> {
  return { ...(openId ? { id: openId } : {}), ...(isTimeEdited ? { at: loggedAt } : {}) };
}

// ---- Photos: held in memory, uploaded only on Save ----

export interface UploadSession {
  /** How many of these files still need uploading (a retry after an error reuses earlier uploads). */
  pending(files: readonly File[]): number;
  /** Uploads each file not yet uploaded (retries reuse earlier uploads) and returns their paths in order. */
  uploadAll(files: readonly File[]): Promise<string[]>;
  /** After a successful save: deletes uploads the saved row doesn't use (photos removed before saving). */
  confirmSaved(): Promise<void>;
  /** Cancel after a failed save: deletes everything uploaded so far. With nothing uploaded this does nothing. */
  discard(): Promise<void>;
}

export function createUploadSession(
  upload: (file: File) => Promise<string>, remove: (paths: string[]) => Promise<void>,
): UploadSession {
  const uploaded = new Map<File, string>();
  let used: string[] = [];
  const removeAll = async (paths: string[]) => { if (paths.length) await remove(paths); };
  return {
    pending: (files) => files.filter((f) => !uploaded.has(f)).length,
    async uploadAll(files) {
      for (const file of files) if (!uploaded.has(file)) uploaded.set(file, await upload(file));
      used = files.map((f) => uploaded.get(f)!);
      return used;
    },
    async confirmSaved() {
      const unused = [...uploaded.values()].filter((p) => !used.includes(p));
      uploaded.clear();
      await removeAll(unused);
    },
    async discard() {
      const all = [...uploaded.values()];
      uploaded.clear();
      used = [];
      await removeAll(all);
    },
  };
}

// ---- Double submit ----

export function createSubmitGuard(): { tryStart: () => boolean; finish: () => void } {
  let isBusy = false;
  return {
    tryStart: () => { if (isBusy) return false; isBusy = true; return true; },
    finish: () => { isBusy = false; },
  };
}

// ---- Tiles ----

const MIN_MS = 60_000;
/** "just now", "12m ago", "2h ago", "3d ago". */
export function shortAgo(fromMs: number, nowMs: number): string {
  const minutes = Math.max(0, Math.floor((nowMs - fromMs) / MIN_MS));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h ago` : `${Math.floor(hours / 24)}d ago`;
}

/** The small line under a tile's label: time since the last log, "none yet", or "Sleeping 1h 20m" while asleep. */
export function tileSubtitle(
  tile: { lastAt: string | null; sleepingSince?: string | null }, nowMs: number | null,
): string {
  if (tile.sleepingSince) return nowMs === null ? "Sleeping" : `Sleeping ${formatSleepDuration(nowMs - new Date(tile.sleepingSince).getTime())}`;
  if (!tile.lastAt) return "none yet";
  return nowMs === null ? "" : shortAgo(new Date(tile.lastAt).getTime(), nowMs);
}

// ---- Note hints ----

const NOTE_PLACEHOLDERS: Record<EditKind, string> = {
  milk: "e.g. 3.5 oz",
  feed: "e.g. 120 mL, left side",
  pee: "e.g. very wet, strong smell",
  poop: "e.g. runny, yellow, rash",
  diaper_change: "e.g. cream applied",
  sleep: "",
};

/** The Note field's hint for each dialog, so milk doesn't suggest "runny, rash". */
export const notePlaceholder = (kind: EditKind): string => NOTE_PLACEHOLDERS[kind] ?? "Add a note";
