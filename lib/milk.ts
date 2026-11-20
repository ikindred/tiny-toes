// Milk storage rules and helpers. Pure (no server or browser imports) so server actions,
// client components and `npm test` can all share it.
import { anniversary } from "./age.ts";

export type MilkType = "breast" | "formula";
export type MilkState = "fresh" | "warmed" | "leftover" | "thawed";
export type MilkLocation = "room" | "fridge" | "freezer";
export type MilkThawMethod = "fridge" | "room";

export const MILK_TYPES: readonly MilkType[] = ["breast", "formula"];
export const MILK_STATES: readonly MilkState[] = ["fresh", "warmed", "leftover", "thawed"];
export const MILK_LOCATIONS: readonly MilkLocation[] = ["room", "fridge", "freezer"];
export const MILK_THAW_METHODS: readonly MilkThawMethod[] = ["fridge", "room"];

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/**
 * How long milk stays usable, counted from the clock start for that state.
 * Sources: CDC "Breast Milk Storage and Preparation", CDC "Infant Formula Preparation and Storage" and
 * AAP HealthyChildren, for healthy full-term babies. Not medical advice.
 * Formula "warmed" (1 hour) is a conservative app choice, NOT an official rule.
 */
export const DISCARD_AFTER_MS = {
  breast: {
    freshRoom: 4 * HOUR_MS, // CDC: up to 4 hours at <= 25C / 77F, counted from when pumped
    freshFridge: 4 * DAY_MS, // CDC: up to 4 days
    thawedFridge: 24 * HOUR_MS, // CDC: 24 hours, counted from when COMPLETELY thawed
    thawedRoom: 2 * HOUR_MS, // CDC: 1-2 hours after reaching room temperature / warm-water thaw
    warmed: 2 * HOUR_MS,
    leftover: 2 * HOUR_MS, // CDC: within 2 hours after the baby finishes feeding
  },
  formula: {
    freshRoom: 2 * HOUR_MS, // CDC: within 2 hours of preparing
    freshFridge: 24 * HOUR_MS, // CDC: within 24 hours of preparing
    warmed: 1 * HOUR_MS,
    leftover: 1 * HOUR_MS, // CDC: discard within 1 hour of the start of feeding; don't refrigerate
  },
} as const;

/** CDC: best within about 6 months in the freezer; up to 12 months is acceptable. */
export const BREAST_FREEZER_BEST_MONTHS = 6;
export const BREAST_FREEZER_ACCEPTABLE_MAX_MONTHS = 12;
export const FREEZER_HELPER_TEXT = `Best within ${BREAST_FREEZER_BEST_MONTHS} months, up to ${BREAST_FREEZER_ACCEPTABLE_MAX_MONTHS} acceptable`;

/** Items with more time left than this show "Use by <date>" instead of a ticking countdown. */
export const DATE_DISPLAY_THRESHOLD_MS = 48 * HOUR_MS;

/** App timezone offset (Asia/Manila has no DST), used for calendar-month math. */
const DEFAULT_UTC_OFFSET = "+08:00";

export interface MilkSelection {
  type: MilkType;
  state: MilkState;
  /** Only set when state is "fresh". */
  location: MilkLocation | null;
  /** Only set (and required) when state is "thawed". */
  thawMethod?: MilkThawMethod | null;
}

interface DiscardInput extends MilkSelection {
  clockStart: Date;
  /** "+08:00"-style offset of the app timezone, for calendar-month math. */
  utcOffset?: string;
}

function offsetMinutes(offset: string): number {
  const match = /^([+-])(\d{2}):(\d{2})$/.exec(offset);
  if (!match) throw new Error(`Invalid UTC offset: ${offset}`);
  return (match[1] === "-" ? -1 : 1) * (Number(match[2]) * 60 + Number(match[3]));
}

/** Adds calendar months in the app timezone, clamping to month end (freeze Aug 31 -> Feb 28/29). Keeps time of day. */
export function addCalendarMonths(start: Date, months: number, utcOffset: string): Date {
  const shiftMs = offsetMinutes(utcOffset) * 60_000;
  const local = new Date(start.getTime() + shiftMs);
  const target = anniversary(
    { year: local.getUTCFullYear(), month: local.getUTCMonth() + 1, day: local.getUTCDate() }, months,
  );
  const timeOfDayMs = local.getTime() - Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return new Date(Date.UTC(target.year, target.month - 1, target.day) + timeOfDayMs - shiftMs);
}

const FORMULA_FREEZE_MESSAGE = "Prepared formula should not be frozen.";
const NEEDS_LOCATION_MESSAGE = "Fresh milk needs a storage place (room, fridge or freezer).";
const NEEDS_THAW_METHOD_MESSAGE = "Choose how the milk was thawed (fridge or room temperature).";

const isFormulaFrozen = ({ type, state, location }: MilkSelection) =>
  type === "formula" && (state === "thawed" || location === "freezer");

/** The instant after which the milk must be thrown out (for freezer: the "use by" date). Throws on an invalid combination. */
export function computeDiscardBy(input: DiscardInput): Date {
  const { type, state, location, thawMethod, clockStart, utcOffset = DEFAULT_UTC_OFFSET } = input;
  if (type !== "breast" && type !== "formula") throw new Error("Unknown milk type.");
  if (isFormulaFrozen(input)) throw new Error(FORMULA_FREEZE_MESSAGE);
  const after = (ms: number) => new Date(clockStart.getTime() + ms);

  if (state === "fresh") {
    const rules = DISCARD_AFTER_MS[type];
    if (location === "room") return after(rules.freshRoom);
    if (location === "fridge") return after(rules.freshFridge);
    if (location === "freezer") return addCalendarMonths(clockStart, BREAST_FREEZER_BEST_MONTHS, utcOffset);
    throw new Error(NEEDS_LOCATION_MESSAGE);
  }
  if (state === "thawed") {
    const rules = DISCARD_AFTER_MS.breast;
    if (thawMethod === "fridge") return after(rules.thawedFridge);
    if (thawMethod === "room") return after(rules.thawedRoom);
    throw new Error(NEEDS_THAW_METHOD_MESSAGE);
  }
  if (state === "warmed") return after(DISCARD_AFTER_MS[type].warmed);
  if (state === "leftover") return after(DISCARD_AFTER_MS[type].leftover);
  throw new Error("Unknown milk state.");
}

const isOneOf = <T extends string>(list: readonly T[], value: string | null | undefined): value is T =>
  value != null && (list as readonly string[]).includes(value);

/** Validates raw form values into a MilkSelection. Throws an Error with a user-readable message. */
export function parseMilkSelection(raw: {
  type: string | null; state: string | null; location: string | null; thawMethod?: string | null;
}): MilkSelection {
  if (!isOneOf(MILK_TYPES, raw.type)) throw new Error("Choose breast milk or formula.");
  if (!isOneOf(MILK_STATES, raw.state)) throw new Error("Choose fresh, warmed, leftover or thawed.");
  const { type, state } = raw;
  if (type === "formula" && (state === "thawed" || raw.location === "freezer")) {
    throw new Error(FORMULA_FREEZE_MESSAGE);
  }
  if (state === "thawed") {
    if (!isOneOf(MILK_THAW_METHODS, raw.thawMethod)) throw new Error(NEEDS_THAW_METHOD_MESSAGE);
    return { type, state, location: null, thawMethod: raw.thawMethod };
  }
  if (state !== "fresh") return { type, state, location: null };
  if (!isOneOf(MILK_LOCATIONS, raw.location)) throw new Error(NEEDS_LOCATION_MESSAGE);
  return { type, state, location: raw.location };
}

/** What the clock start means for this combination, so the time field is unambiguous. */
export function clockLabel(
  type: MilkType, state: MilkState, location?: MilkLocation | null, thawMethod?: MilkThawMethod | null,
): string {
  if (state === "warmed") return "Time warmed";
  if (state === "thawed") return thawMethod === "room" ? "Time brought to room temperature" : "Time completely thawed";
  if (state === "fresh") {
    if (location === "freezer") return "Time frozen";
    return type === "breast" ? "Time pumped" : "Time prepared";
  }
  return type === "breast" ? "Time baby finished feeding" : "Time baby started feeding";
}

const TYPE_LABEL: Record<MilkType, string> = { breast: "Breast milk", formula: "Formula" };
const STATE_LABEL: Record<MilkState, string> = { fresh: "Fresh", warmed: "Warmed", leftover: "Leftover", thawed: "Thawed" };
const LOCATION_LABEL: Record<MilkLocation, string> = { room: "Room temp", fridge: "Fridge", freezer: "Freezer" };
const THAW_LABEL: Record<MilkThawMethod, string> = { fridge: "In the fridge", room: "Room temp or warm water" };

export const milkTypeLabel = (t: MilkType) => TYPE_LABEL[t];
export const milkStateLabel = (s: MilkState) => STATE_LABEL[s];
export const milkLocationLabel = (l: MilkLocation) => LOCATION_LABEL[l];
export const milkThawLabel = (m: MilkThawMethod) => THAW_LABEL[m];

/** "Breast milk · Fresh · Room temp", "Breast milk · Thawed · In the fridge" */
export function describeMilk({ type, state, location, thawMethod }: MilkSelection): string {
  return [
    milkTypeLabel(type), milkStateLabel(state),
    location ? milkLocationLabel(location) : null,
    thawMethod ? milkThawLabel(thawMethod) : null,
  ].filter(Boolean).join(" · ");
}

// ---- Safety warnings: the single source of truth for every warning string in the app. ----

export type WarningSeverity = "firm" | "advisory";

export interface MilkWarning {
  id: number;
  severity: WarningSeverity;
  message: string;
  /** Only the formula-frozen rule blocks saving. */
  blocksSave: boolean;
  applies: (selection: MilkSelection) => boolean;
}

export const MILK_WARNINGS: readonly MilkWarning[] = [
  {
    id: 1, severity: "firm", blocksSave: false,
    message: "Milk your baby drank from can't be saved for a later feed. Use it within 2 hours, then discard it. Don't put it back in the fridge or freezer.",
    applies: (s) => s.type === "breast" && s.state === "leftover",
  },
  {
    id: 2, severity: "firm", blocksSave: false,
    message: "Throw out formula your baby drank from. Don't refrigerate it to save for later.",
    applies: (s) => s.type === "formula" && s.state === "leftover",
  },
  {
    id: 3, severity: "firm", blocksSave: true,
    message: FORMULA_FREEZE_MESSAGE,
    applies: isFormulaFrozen,
  },
  {
    id: 4, severity: "firm", blocksSave: false,
    message: "Never refreeze thawed milk.",
    applies: (s) => s.type === "breast" && s.state === "thawed",
  },
  {
    id: 5, severity: "advisory", blocksSave: false,
    message: "Warmed milk should be used within 2 hours. Putting it back in the fridge or freezer, or re-warming it, is not recommended.",
    applies: (s) => s.type === "breast" && s.state === "warmed",
  },
];

export const milkWarnings = (selection: MilkSelection): MilkWarning[] =>
  MILK_WARNINGS.filter((w) => w.applies(selection));

export const isSaveBlocked = (selection: MilkSelection): boolean =>
  milkWarnings(selection).some((w) => w.blocksSave);

/** Plain, serializable warning for passing from server components to client components. */
export interface WarningLine { id: number; severity: WarningSeverity; message: string }
export const warningLines = (selection: MilkSelection): WarningLine[] =>
  milkWarnings(selection).map(({ id, severity, message }) => ({ id, severity, message }));

export const EXPIRED_MESSAGE = "Discard now. Don't refrigerate or refreeze.";
export const FREEZER_PAST_BEST_MESSAGE = "Past best quality, check before using";
export const MILK_GUIDANCE_NOTE =
  "Based on CDC and AAP guidance for healthy full-term babies; advisory items are conservative advice, not official rules. Check with your pediatrician.";

/** Expiry table shown in the help sheet. */
export const EXPIRY_TABLE: readonly { milk: string; situation: string; window: string; clock: string }[] = [
  { milk: "Breast milk", situation: "Fresh, room temp (up to 25C / 77F)", window: "4 hours", clock: "Time pumped" },
  { milk: "Breast milk", situation: "Fresh, fridge", window: "4 days", clock: "Time pumped" },
  { milk: "Breast milk", situation: "Fresh, freezer", window: `${BREAST_FREEZER_BEST_MONTHS} months (up to ${BREAST_FREEZER_ACCEPTABLE_MAX_MONTHS} acceptable)`, clock: "Time frozen" },
  { milk: "Breast milk", situation: "Thawed in the fridge", window: "24 hours", clock: "Time completely thawed" },
  { milk: "Breast milk", situation: "Thawed at room temp or in warm water", window: "2 hours", clock: "Time brought to room temperature" },
  { milk: "Breast milk", situation: "Warmed", window: "2 hours", clock: "Time warmed" },
  { milk: "Breast milk", situation: "Leftover from a feed", window: "2 hours", clock: "Time baby finished feeding" },
  { milk: "Formula", situation: "Prepared, room temp", window: "2 hours", clock: "Time prepared" },
  { milk: "Formula", situation: "Prepared, fridge", window: "24 hours", clock: "Time prepared" },
  { milk: "Formula", situation: "Warmed (conservative app choice)", window: "1 hour", clock: "Time warmed" },
  { milk: "Formula", situation: "Leftover from a feed (don't refrigerate)", window: "1 hour", clock: "Time baby started feeding" },
];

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
  milk_thaw_method: MilkThawMethod | null;
  /** Cached lifecycle status; milk_events is the source of truth */
  milk_status: string | null;
  discard_by: string;
  milk_closed_at: string | null;
  milk_closed_reason: "finished" | "discarded" | null;
}

/** The selection part of a stored milk row. */
export const logSelection = (log: MilkLog): MilkSelection => ({
  type: log.milk_type, state: log.milk_state, location: log.milk_location, thawMethod: log.milk_thaw_method,
});

/** Prefill for the milk sheet when editing. */
export interface MilkFormInitial {
  id: string;
  type: MilkType;
  state: MilkState;
  location: MilkLocation | null;
  thawMethod: MilkThawMethod | null;
  /** datetime-local value in the app timezone */
  time: string;
  note: string;
  photos: { path: string; url: string }[];
}
