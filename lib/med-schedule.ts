// A medication's daily schedule: the form's chips and time list, and a defensive reader for what is stored.
// Pure (no DB, no clock), shared by the form, the server actions, the reminder emails and `npm test`.
import { addDays } from "./quick-days.ts";

export const MIN_TIMES = 1;
export const MAX_TIMES = 8;

// ---- Frequency chips ----

export const FREQUENCIES = ["once", "twice", "three", "four", "custom"] as const;
export type Frequency = (typeof FREQUENCIES)[number];

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  once: "Once a day", twice: "2 times a day", three: "3 times a day", four: "4 times a day", custom: "Custom",
};

/** The times a chip starts with. Custom has none of its own: it keeps whatever is there. */
export const FREQUENCY_DEFAULTS: Record<Exclude<Frequency, "custom">, readonly string[]> = {
  once: ["08:00"],
  twice: ["08:00", "20:00"],
  three: ["08:00", "14:00", "20:00"],
  four: ["06:00", "12:00", "18:00", "22:00"],
};

const FIXED_COUNT: Record<Exclude<Frequency, "custom">, number> = { once: 1, twice: 2, three: 3, four: 4 };

/** The chip that matches a list: its count for 1 to 4 times, otherwise Custom. */
export function frequencyOf(times: readonly string[]): Frequency {
  const match = (Object.keys(FIXED_COUNT) as (keyof typeof FIXED_COUNT)[]).find((key) => FIXED_COUNT[key] === times.length);
  return match ?? "custom";
}

/**
 * The time fields after choosing a chip. Times the user already edited are kept when the counts match (and always for
 * Custom); otherwise the chip's own defaults replace them.
 */
export function switchFrequency(current: readonly string[], to: Frequency): string[] {
  if (to === "custom") return [...current];
  return current.length === FIXED_COUNT[to] ? [...current] : [...FREQUENCY_DEFAULTS[to]];
}

const ADD_SUGGESTIONS = ["08:00", "12:00", "16:00", "20:00", "06:00", "10:00", "14:00", "18:00", "22:00", "00:00"];

/** One more time field (Custom's "Add time"): the first suggested time not already used, up to MAX_TIMES. */
export function addTime(times: readonly string[]): string[] {
  if (times.length >= MAX_TIMES) return [...times];
  const next = ADD_SUGGESTIONS.find((t) => !times.includes(t)) ?? "12:00";
  return [...times, next];
}

/** Removes one time field, never going below MIN_TIMES. */
export function removeTime(times: readonly string[], index: number): string[] {
  return times.length <= MIN_TIMES ? [...times] : times.filter((_, i) => i !== index);
}

// ---- Time parsing ----

const pad = (n: number) => String(n).padStart(2, "0");

/** "8:00", "08:00", "8:00 PM", "8pm" as "HH:MM" (24h), or null when it isn't a time. */
export function parseTimeToken(token: string): string | null {
  const match = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(token.trim());
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = match[2] === undefined ? 0 : Number(match[2]);
  const meridiem = match[3]?.toLowerCase();
  if (match[2] === undefined && !meridiem) return null; // a bare number like "1" is not a time
  if (minutes > 59) return null;
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    hours = (hours % 12) + (meridiem === "pm" ? 12 : 0);
  } else if (hours > 23) return null;
  return `${pad(hours)}:${pad(minutes)}`;
}

export interface ParsedTimes {
  /** Valid times, "HH:MM", sorted and without duplicates */
  times: string[];
  /** Entries that could not be read as a time (kept so the UI can say so) */
  invalid: string[];
}

/**
 * Reads whatever the times column holds: a proper list, an old comma-separated string inside a one-item list
 * ("08:00, 20:00"), a stray "1", empty, or null. Never throws.
 */
export function parseStoredTimes(raw: unknown): ParsedTimes {
  const entries = Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : [];
  const tokens = entries.flatMap((entry) => (typeof entry === "string" ? entry.split(/[,;]/) : []))
    .map((token) => token.trim()).filter(Boolean);
  const times = new Set<string>();
  const invalid: string[] = [];
  for (const token of tokens) {
    const parsed = parseTimeToken(token);
    if (parsed) times.add(parsed);
    else invalid.push(token);
  }
  return { times: [...times].sort(), invalid };
}

/** True when the medication has no usable schedule: nothing stored, or something unreadable. */
export function needsTime(raw: unknown): boolean {
  const { times, invalid } = parseStoredTimes(raw);
  return times.length === 0 || invalid.length > 0;
}

/** The times reminders and the Today card may use: the valid list, or none while anything is unreadable. */
export const usableTimes = (raw: unknown): string[] => (needsTime(raw) ? [] : parseStoredTimes(raw).times);

// ---- Form validation ----

export interface TimesValidation {
  /** One message per field (null when fine), in field order */
  errors: (string | null)[];
  /** The sorted, unique, valid times when every field is fine; otherwise empty */
  times: string[];
  isValid: boolean;
}

export const TIME_INVALID_MESSAGE = "Enter a time like 08:00.";
export const TIME_DUPLICATE_MESSAGE = "This time is already in the list.";

/** Checks the fields as typed: each must be a valid HH:MM, and none may repeat an earlier one. */
export function validateTimes(fields: readonly string[]): TimesValidation {
  const seen = new Set<string>();
  const errors = fields.map((value) => {
    const parsed = /^([01]\d|2[0-3]):[0-5]\d$/.test(value) ? value : null;
    if (!parsed) return TIME_INVALID_MESSAGE;
    if (seen.has(parsed)) return TIME_DUPLICATE_MESSAGE;
    seen.add(parsed);
    return null;
  });
  const isValid = fields.length >= MIN_TIMES && fields.length <= MAX_TIMES && errors.every((e) => e === null);
  return { errors, isValid, times: isValid ? [...seen].sort() : [] };
}

// ---- End date chips ----

export const END_CHOICES = ["ongoing", "7d", "14d", "custom"] as const;
export type EndChoice = (typeof END_CHOICES)[number];
export const END_LABEL: Record<EndChoice, string> = { ongoing: "Ongoing", "7d": "7 days", "14d": "14 days", custom: "Custom date" };
const END_DAYS: Record<"7d" | "14d", number> = { "7d": 7, "14d": 14 };

/** The stored end date for a chip: ongoing stores none; N days counts the start day, so it ends N-1 days later. */
export function endDateFor(choice: EndChoice, startDate: string, customDate: string | null): string | null {
  if (choice === "ongoing") return null;
  if (choice === "custom") return customDate || null;
  return addDays(startDate, END_DAYS[choice] - 1);
}

export function endChoiceOf(startDate: string, endDate: string | null): EndChoice {
  if (!endDate) return "ongoing";
  return (Object.keys(END_DAYS) as ("7d" | "14d")[]).find((key) => endDate === addDays(startDate, END_DAYS[key] - 1)) ?? "custom";
}

// ---- Reminders ----

export interface ReminderMedication {
  times: unknown; start_date: string; end_date: string | null; active: boolean;
  /** Missing on rows from before the column existed: treated as on */
  email_reminder?: boolean | null;
}

/**
 * The schedule the reminder emails use. Inactive, ended or "email me" turned off gives no reminders, and so does a
 * schedule that needs a time, so a legacy "1" never sends anything until it is fixed.
 */
export function reminderSchedule(med: ReminderMedication) {
  const times = usableTimes(med.times);
  return {
    times, startDate: med.start_date, endDate: med.end_date,
    isActive: med.active && med.email_reminder !== false && times.length > 0,
  };
}

// ---- Form fields to row ----

export interface ScheduleFields { times: string[]; start_date: string; end_date: string | null; email_reminder: boolean }

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Reads the schedule part of the medication form. Throws a readable message for the first problem. */
export function parseMedicationSchedule(get: (name: string) => string | null): ScheduleFields {
  const check = validateTimes((get("times") ?? "").split(",").map((t) => t.trim()));
  if (!check.isValid) {
    throw new Error(check.errors.find((e) => e !== null) ?? `Choose between ${MIN_TIMES} and ${MAX_TIMES} times.`);
  }
  const start = get("start_date");
  if (!start || !DATE_ONLY.test(start)) throw new Error("Choose a start date.");
  const end = get("end_date");
  if (end && !DATE_ONLY.test(end)) throw new Error("Choose a valid end date.");
  if (end && end < start) throw new Error("The end date can't be before the start date.");
  return { times: check.times, start_date: start, end_date: end || null, email_reminder: get("email_reminder") !== "0" };
}
