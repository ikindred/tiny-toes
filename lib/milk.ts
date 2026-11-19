// Milk storage rules and helpers. Pure (no server or browser imports) so server actions,
// client components and `npm test` can all share it.

export type MilkType = "breast" | "formula";
export type MilkState = "fresh" | "warmed" | "leftover";
export type MilkLocation = "room" | "fridge";

export const MILK_TYPES: readonly MilkType[] = ["breast", "formula"];
export const MILK_STATES: readonly MilkState[] = ["fresh", "warmed", "leftover"];
export const MILK_LOCATIONS: readonly MilkLocation[] = ["room", "fridge"];

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * How long milk stays usable, counted from the clock start for that state.
 * Source: CDC "Proper Storage and Preparation of Breast Milk" and "Infant Formula Preparation and
 * Storage", for healthy full-term babies. Formula warmed/leftover is deliberately conservative
 * (1 hour) because we don't track when the bottle was prepared. Not medical advice.
 */
export const DISCARD_AFTER_MS = {
  breast: { freshRoom: 4 * HOUR_MS, freshFridge: 4 * DAY_MS, warmed: 2 * HOUR_MS, leftover: 2 * HOUR_MS },
  formula: { freshRoom: 2 * HOUR_MS, freshFridge: 24 * HOUR_MS, warmed: 1 * HOUR_MS, leftover: 1 * HOUR_MS },
} as const;

export interface MilkSelection {
  type: MilkType;
  state: MilkState;
  /** Only set when state is "fresh". */
  location: MilkLocation | null;
}

interface DiscardInput extends MilkSelection {
  clockStart: Date;
}

/** The instant after which the milk must be thrown out. Throws on an invalid combination. */
export function computeDiscardBy({ type, state, location, clockStart }: DiscardInput): Date {
  const rules = DISCARD_AFTER_MS[type];
  if (!rules) throw new Error("Unknown milk type.");
  let afterMs: number;
  if (state === "fresh") {
    if (location === "room") afterMs = rules.freshRoom;
    else if (location === "fridge") afterMs = rules.freshFridge;
    else throw new Error("Fresh milk needs a storage place (room or fridge).");
  } else if (state === "warmed") {
    afterMs = rules.warmed;
  } else if (state === "leftover") {
    afterMs = rules.leftover;
  } else {
    throw new Error("Unknown milk state.");
  }
  return new Date(clockStart.getTime() + afterMs);
}

const isOneOf = <T extends string>(list: readonly T[], value: string | null): value is T =>
  value !== null && (list as readonly string[]).includes(value);

/** Validates raw form values into a MilkSelection. Throws an Error with a user-readable message. */
export function parseMilkSelection(raw: { type: string | null; state: string | null; location: string | null }): MilkSelection {
  if (!isOneOf(MILK_TYPES, raw.type)) throw new Error("Choose breast milk or formula.");
  if (!isOneOf(MILK_STATES, raw.state)) throw new Error("Choose fresh, warmed or leftover.");
  if (raw.state !== "fresh") return { type: raw.type, state: raw.state, location: null };
  if (!isOneOf(MILK_LOCATIONS, raw.location)) throw new Error("Fresh milk needs a storage place (room or fridge).");
  return { type: raw.type, state: raw.state, location: raw.location };
}

/** What the clock start means for this combination, so the time field is unambiguous. */
export function clockLabel(type: MilkType, state: MilkState): string {
  if (state === "warmed") return "Time warmed";
  if (state === "fresh") return type === "breast" ? "Time pumped" : "Time prepared";
  return type === "breast" ? "Time baby finished feeding" : "Time baby started feeding";
}

const TYPE_LABEL: Record<MilkType, string> = { breast: "Breast milk", formula: "Formula" };
const STATE_LABEL: Record<MilkState, string> = { fresh: "Fresh", warmed: "Warmed", leftover: "Leftover" };
const LOCATION_LABEL: Record<MilkLocation, string> = { room: "Room temp", fridge: "Fridge" };

export const milkTypeLabel = (t: MilkType) => TYPE_LABEL[t];
export const milkStateLabel = (s: MilkState) => STATE_LABEL[s];
export const milkLocationLabel = (l: MilkLocation) => LOCATION_LABEL[l];

/** "Breast milk · Fresh · Room temp" */
export function describeMilk({ type, state, location }: MilkSelection): string {
  return [milkTypeLabel(type), milkStateLabel(state), location ? milkLocationLabel(location) : null]
    .filter(Boolean).join(" · ");
}

/** Server actions return this instead of throwing, so the message survives production error masking. */
export type MilkResult = { ok: true } | { error: string };

export type MilkStatus = "ok" | "soon" | "expired";

export const SOON_THRESHOLD_MS = 30 * 60 * 1000;

export function milkStatus(discardBy: Date, now: number): { status: MilkStatus; remainingMs: number } {
  const remainingMs = discardBy.getTime() - now;
  if (remainingMs <= 0) return { status: "expired", remainingMs };
  return { status: remainingMs < SOON_THRESHOLD_MS ? "soon" : "ok", remainingMs };
}

/** "1h 20m", "12m", "3d 4h": compact time-left text. */
export function formatRemaining(ms: number): string {
  const mins = Math.max(0, Math.ceil(ms / 60_000));
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ${mins % 60}m`;
  return `${Math.floor(hours / 24)}d ${hours % 24}h`;
}

/** Value for <input type="datetime-local"> showing an instant as wall-clock time in `timeZone`. */
export function toLocalInputValue(date: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(date);
  return `${day}T${time}`;
}

/** A milk row as stored in quick_logs. */
export interface MilkLog {
  id: string;
  logged_at: string;
  note: string | null;
  photo_paths: string[];
  milk_type: MilkType;
  milk_state: MilkState;
  milk_location: MilkLocation | null;
  discard_by: string;
  milk_closed_at: string | null;
  milk_closed_reason: "finished" | "discarded" | null;
}

/** Prefill for the milk sheet when editing. */
export interface MilkFormInitial {
  id: string;
  type: MilkType;
  state: MilkState;
  location: MilkLocation | null;
  /** datetime-local value in the app timezone */
  time: string;
  note: string;
  photos: { path: string; url: string }[];
}
