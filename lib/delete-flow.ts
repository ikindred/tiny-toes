// The two-step delete inside a details sheet: "Delete" only asks; the delete action runs on "Yes, delete" and nowhere else.

export type DeleteStep = "idle" | "confirming";
export type DeleteEvent = "ask" | "keep" | "confirm";

export interface DeleteTransition { step: DeleteStep; shouldRun: boolean }

/** Pure state machine. `shouldRun` is true only for a confirm that follows an ask; every other event is harmless. */
export function nextDeleteStep(step: DeleteStep, event: DeleteEvent): DeleteTransition {
  if (event === "ask") return { step: "confirming", shouldRun: false };
  if (event === "keep") return { step: "idle", shouldRun: false };
  return { step, shouldRun: step === "confirming" };
}

/** "Open details for Pee, 1:17 PM": the accessible name of a row's button. */
export const rowOpenLabel = (label: string, timeText: string): string => `Open details for ${label}, ${timeText}`;

export const DELETE_NOTE_QUESTION = "Delete this note?";
export const DELETE_MEASUREMENT_QUESTION = "Delete this measurement?";
export const DELETE_ENTRY_QUESTION = "Delete this diary entry?";
export const DELETE_MILK_QUESTION = "Delete this milk and its whole trace?";
export const DELETE_WARNING = "This can't be undone.";
