// Notification preferences: defaults, resolution at send time, and the settings-form parsing. Pure.

export type NotificationKindId =
  | "appointment_reminder" | "medication_due" | "missed_medication" | "birthday_monthly" | "birthday_yearly" | "milk_expiring";
export type PrefFlag =
  | "appointmentReminders" | "medicationReminders" | "missedMedAlerts" | "birthdayMonthly" | "birthdayYearly" | "milkExpiring";

export interface NotificationPrefs {
  emailEnabled: boolean;
  appointmentReminders: boolean;
  medicationReminders: boolean;
  missedMedAlerts: boolean;
  birthdayMonthly: boolean;
  birthdayYearly: boolean;
  milkExpiring: boolean;
  appointmentLeadMinutes: number[];
  missedMedDelayMinutes: number;
  /** When the row was last saved; null for the all-defaults case (no row). */
  updatedAt: Date | null;
}

/** A notification_prefs row as the database returns it (any field may be absent or null). */
export interface PrefsRow {
  email_enabled?: boolean | null;
  appointment_reminders?: boolean | null;
  medication_reminders?: boolean | null;
  missed_med_alerts?: boolean | null;
  birthday_monthly?: boolean | null;
  birthday_yearly?: boolean | null;
  milk_expiring?: boolean | null;
  appointment_lead_minutes?: number[] | null;
  missed_med_delay_minutes?: number | null;
  updated_at?: string | null;
}

export const DEFAULT_LEAD_MINUTES: readonly number[] = [1440, 60];
export const DEFAULT_MISSED_DELAY_MINUTES = 30;

export const DEFAULT_PREFS: NotificationPrefs = {
  emailEnabled: true,
  appointmentReminders: true,
  medicationReminders: true,
  missedMedAlerts: true,
  birthdayMonthly: true,
  birthdayYearly: true,
  milkExpiring: true,
  appointmentLeadMinutes: [...DEFAULT_LEAD_MINUTES],
  missedMedDelayMinutes: DEFAULT_MISSED_DELAY_MINUTES,
  updatedAt: null,
};

/** A missing row (or missing fields) means defaults: everything on. */
export function resolvePrefs(row: PrefsRow | null | undefined): NotificationPrefs {
  if (!row) return { ...DEFAULT_PREFS, appointmentLeadMinutes: [...DEFAULT_LEAD_MINUTES] };
  const updatedAt = row.updated_at ? new Date(row.updated_at) : null;
  return {
    emailEnabled: row.email_enabled ?? true,
    appointmentReminders: row.appointment_reminders ?? true,
    medicationReminders: row.medication_reminders ?? true,
    missedMedAlerts: row.missed_med_alerts ?? true,
    birthdayMonthly: row.birthday_monthly ?? true,
    birthdayYearly: row.birthday_yearly ?? true,
    milkExpiring: row.milk_expiring ?? true,
    appointmentLeadMinutes: row.appointment_lead_minutes ? [...row.appointment_lead_minutes] : [...DEFAULT_LEAD_MINUTES],
    missedMedDelayMinutes: row.missed_med_delay_minutes ?? DEFAULT_MISSED_DELAY_MINUTES,
    updatedAt: updatedAt && !Number.isNaN(updatedAt.getTime()) ? updatedAt : null,
  };
}

export type SkipReason = "master_off" | "kind_off" | "before_prefs_change" | "already_given" | "already_sent" | "no_email";

/**
 * Why a notification due at `dueAt` must not be sent to this member, or null to send it.
 * This is the single preference gate, applied by the sender for every kind. A user with no prefs row counts as
 * enabled. Master off blocks everything; otherwise the kind's own toggle decides. Nothing is written to the
 * log for a preference skip, so turning a toggle back on still lets a still-relevant event send.
 *
 * For window-based kinds (appointments, doses) anything due before the member last saved their settings is also
 * skipped, so re-enabling never delivers a backlog. Date-based kinds (birthdays, milk) pass
 * `isChangeGateApplied: false` because they stay relevant all day.
 */
export function prefSkipReason(
  prefs: NotificationPrefs, flag: PrefFlag, dueAt: Date, isChangeGateApplied = true,
): SkipReason | null {
  if (!prefs.emailEnabled) return "master_off";
  if (!prefs[flag]) return "kind_off";
  if (isChangeGateApplied && prefs.updatedAt && dueAt.getTime() < prefs.updatedAt.getTime()) return "before_prefs_change";
  return null;
}

/** Skip reasons that mean "the member chose not to receive this", as opposed to "nothing to send". */
export const PREFERENCE_SKIP_REASONS: readonly SkipReason[] = ["master_off", "kind_off", "before_prefs_change"];

// ---- Settings form ----

export const LEAD_PRESETS: readonly { id: string; label: string; minutes: readonly number[] }[] = [
  { id: "day-hour", label: "1 day and 1 hour before", minutes: [1440, 60] },
  { id: "day", label: "1 day before", minutes: [1440] },
  { id: "hour", label: "1 hour before", minutes: [60] },
  { id: "quarter", label: "15 minutes before", minutes: [15] },
];

export const MISSED_DELAY_OPTIONS: readonly number[] = [15, 30, 60, 120];

/** The preset matching saved lead times, or the default preset when they match none. */
export function leadPresetIdFor(minutes: readonly number[]): string {
  const key = [...minutes].sort((a, b) => b - a).join(",");
  return LEAD_PRESETS.find((p) => p.minutes.join(",") === key)?.id ?? LEAD_PRESETS[0].id;
}

/** One row per notification kind on the settings page. Add an entry here to add a toggle later. */
export const NOTIFICATION_ROWS: readonly {
  field: "appointment_reminders" | "medication_reminders" | "missed_med_alerts" | "birthday_monthly" | "birthday_yearly" | "milk_expiring";
  flag: PrefFlag;
  title: string;
  description: string;
}[] = [
  { field: "appointment_reminders", flag: "appointmentReminders", title: "Appointment reminders",
    description: "An email before each appointment on the calendar." },
  { field: "medication_reminders", flag: "medicationReminders", title: "Medication due",
    description: "An email at each scheduled dose time, unless it's already marked Given." },
  { field: "missed_med_alerts", flag: "missedMedAlerts", title: "Missed medication",
    description: "An email when a dose still isn't marked Given a little after it was due." },
  { field: "birthday_monthly", flag: "birthdayMonthly", title: "Monthly birthdays",
    description: "An email on each monthly birthday during the first year." },
  { field: "birthday_yearly", flag: "birthdayYearly", title: "Yearly birthday",
    description: "An email on every birthday from the first onward." },
  { field: "milk_expiring", flag: "milkExpiring", title: "Milk expiring",
    description: "An email about 30 minutes before open milk has to be discarded." },
];

export interface PrefsUpdate {
  email_enabled: boolean;
  appointment_reminders: boolean;
  medication_reminders: boolean;
  missed_med_alerts: boolean;
  birthday_monthly: boolean;
  birthday_yearly: boolean;
  milk_expiring: boolean;
  appointment_lead_minutes: number[];
  missed_med_delay_minutes: number;
}

/** Validates the settings form. A switch is on when its field is present; selects must be known options. */
export function parsePrefsForm(get: (name: string) => string | null): PrefsUpdate {
  const isOn = (name: string) => get(name) === "on";
  const preset = LEAD_PRESETS.find((p) => p.id === get("lead_preset"));
  if (!preset) throw new Error("Choose when to be reminded about appointments.");
  const delay = Number(get("missed_delay"));
  if (!MISSED_DELAY_OPTIONS.includes(delay)) throw new Error("Choose how long to wait before a missed-medication email.");
  return {
    email_enabled: isOn("email_enabled"),
    appointment_reminders: isOn("appointment_reminders"),
    medication_reminders: isOn("medication_reminders"),
    missed_med_alerts: isOn("missed_med_alerts"),
    birthday_monthly: isOn("birthday_monthly"),
    birthday_yearly: isOn("birthday_yearly"),
    milk_expiring: isOn("milk_expiring"),
    appointment_lead_minutes: [...preset.minutes],
    missed_med_delay_minutes: delay,
  };
}
