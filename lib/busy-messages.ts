// Every message the busy overlay (and a submit button's pending state) can show. Call sites pass a KEY from this map,
// never free text, so the wording lives in one place and "Saving..." can only be chosen where data is really written.

export const BUSY_MESSAGES = {
  /** Auth: shown on the submit button only, never as the full overlay. */
  signIn: "Signing you in...",
  signUp: "Creating your account...",
  signOut: "Signing out...",
  /** Reads: a page or data fetch. */
  loading: "Loading...",
  /** Writes: creating or updating any record, log, note, diary entry, measurement, appointment or medication. */
  save: "Saving...",
  delete: "Deleting...",
  upload: "Uploading photos...",
  sendInvite: "Sending invite...",
  sendTestEmail: "Sending test email...",
  joinWithCode: "Joining the diary...",
  removeMember: "Removing...",
  export: "Preparing export...",
} as const;

export type BusyKey = keyof typeof BUSY_MESSAGES;
export const BUSY_KEYS = Object.keys(BUSY_MESSAGES) as BusyKey[];

export interface UploadProgress { /** the photo being uploaded now, counting from 1 */ current: number; total: number }

/** The text for a key. For uploads with a known count: "Uploading 3 of 8...". */
export function busyMessage(key: BusyKey, progress?: UploadProgress): string {
  if (key === "upload" && progress && progress.total > 0) return `Uploading ${Math.min(progress.current, progress.total)} of ${progress.total}...`;
  return BUSY_MESSAGES[key];
}

/** A key means the full-screen overlay; null means the form only disables itself and its button shows the state (auth). */
export const usesOverlay = (busy: BusyKey | null): busy is BusyKey => busy !== null;

/** An operation that holds the overlay this long is given up on: the overlay goes away and the person is told. */
export const BUSY_TIMEOUT_MS = 30_000;
export const BUSY_TIMEOUT_MESSAGE = "That took too long. Try again.";
