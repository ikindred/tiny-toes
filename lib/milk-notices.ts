// Every notice shown for a live milk batch: the headline, the one-sentence detail, the "Why this time?" arithmetic and
// the tone. Pure, and wording only: the rules, windows and deadlines all come from milk-lifecycle.ts and milk.ts.
import { isTerminalStatus, deriveBatch, type DerivedBatch, type LiveStatus } from "./milk-lifecycle.ts";
import { BREAST_FREEZER_ACCEPTABLE_MAX_MONTHS, BREAST_FREEZER_BEST_MONTHS, DISCARD_AFTER_MS, type MilkType } from "./milk.ts";
import { discardByLabel } from "./milk-time.ts";
import { dateInZone } from "./age.ts";
import { liveEvents, type TraceEvent } from "./milk-rows.ts";

export type NoticeTone = "calm" | "soon" | "expired";

export interface MilkNotice { headline: string; detail: string; why: string; tone: NoticeTone }

/** Under this much time left the notice turns to the "soon" tone. */
export const SOON_MS = 30 * 60_000;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Text and background colours per tone (all pairs meet WCAG AA, checked in the tests). Expired is the only red one. */
export const NOTICE_COLORS: Record<NoticeTone, { background: string; border: string; headline: string; detail: string }> = {
  calm: { background: "#fff9f5", border: "#f6e1d8", headline: "#3b2f3a", detail: "#5f5160" },
  soon: { background: "#fff1c9", border: "#e9c77a", headline: "#5c3f00", detail: "#6b4a00" },
  expired: { background: "#ffe3ea", border: "#f0a6ba", headline: "#8f1f4c", detail: "#a3204f" },
};

// ---- Time and duration wording ----

/**
 * "3:07 PM", "Tomorrow 3:07 PM", "Mon 3:07 PM" for what is coming up. A time on an earlier day, or far away, gets its
 * date ("Nov 20, 2027, 11:00 AM") so a weekday name never stands in for a date that is long gone.
 */
function when(date: Date, now: Date, timeZone: string): string {
  const isEarlierDay = dateInZone(date, timeZone) < dateInZone(now, timeZone);
  if (isEarlierDay || Math.abs(date.getTime() - now.getTime()) > 5 * DAY_MS) {
    const showYear = dateInZone(date, timeZone).slice(0, 4) !== dateInZone(now, timeZone).slice(0, 4);
    return new Intl.DateTimeFormat("en-US", {
      timeZone, month: "short", day: "numeric", ...(showYear ? { year: "numeric" as const } : {}), hour: "numeric", minute: "2-digit",
    }).format(date);
  }
  return discardByLabel(date, now, timeZone);
}

/** "24 hours", "2 hours", "1 hour", and whole days from two days up: "4 days". */
function duration(ms: number): string {
  const unit = ms >= 2 * DAY_MS && ms % DAY_MS === 0 ? { size: DAY_MS, name: "day" } : { size: HOUR_MS, name: "hour" };
  const count = ms / unit.size;
  return `${count} ${unit.name}${count === 1 ? "" : "s"}`;
}

/** "2-hour", "1-hour": the same length as an adjective. */
const durationAdjective = (ms: number): string => `${ms / HOUR_MS}-hour`;

// ---- Copy ----

interface Copy { headline: (time: string) => string; detail: string }

const BREAST_COPY: Record<LiveStatus, Copy> = {
  room: {
    headline: (t) => `Use or chill by ${t}`,
    detail: "Fresh milk is good for 4 hours at room temperature. Put it in the fridge before then to keep it up to 4 days.",
  },
  fridge: {
    headline: (t) => `Use by ${t}`,
    detail: "Fresh milk keeps up to 4 days in the fridge. Freeze it if you won't use it by then.",
  },
  freezer: {
    headline: () => `Best used within ${BREAST_FREEZER_BEST_MONTHS} months`,
    detail: `Quality drops after ${BREAST_FREEZER_BEST_MONTHS} months, and it should be thrown out after ${BREAST_FREEZER_ACCEPTABLE_MAX_MONTHS}. Thaw it in the fridge, not on the counter.`,
  },
  thawed_fridge: {
    headline: (t) => `Use within 24 hours, by ${t}`,
    detail: "Thawed milk stays in the fridge. Don't freeze it again.",
  },
  thawed_room: {
    headline: (t) => `Use within 2 hours, by ${t}`,
    detail: "Thawed milk shouldn't sit out longer. Don't freeze it again.",
  },
  warmed: {
    headline: (t) => `Use by ${t}`,
    detail: "Warmed milk can't go back in the fridge or be warmed again. Pour out whatever is left after the deadline.",
  },
  leftover: {
    headline: (t) => `Finish or pour out by ${t}`,
    detail: "Milk your baby has drunk from can't be saved for another feed. Don't refrigerate or freeze it.",
  },
};

/** Formula has no freezer or thaw, and shorter windows; the wording is just as short. */
const FORMULA_COPY: Partial<Record<LiveStatus, Copy>> = {
  room: {
    headline: (t) => `Use or chill by ${t}`,
    detail: "Prepared formula is good for 2 hours at room temperature. Put it in the fridge before then to keep it up to 24 hours.",
  },
  fridge: {
    headline: (t) => `Use by ${t}`,
    detail: "Prepared formula keeps up to 24 hours in the fridge. Don't freeze it.",
  },
  warmed: {
    headline: (t) => `Use by ${t}`,
    detail: "Warmed formula can't go back in the fridge or be warmed again. Pour out whatever is left after the deadline.",
  },
  leftover: {
    headline: (t) => `Finish or pour out by ${t}`,
    detail: "Formula your baby has drunk from can't be saved for another feed. Don't refrigerate it.",
  },
};

const copyFor = (type: MilkType, status: LiveStatus): Copy => (type === "formula" ? FORMULA_COPY[status] : undefined) ?? BREAST_COPY[status];

// ---- "Why this time?" ----

/** The arithmetic behind the deadline, built from the batch's real steps and the same windows the rules use. */
function whyText(type: MilkType, batch: DerivedBatch, now: Date, timeZone: string): string {
  const w = (date: Date) => when(date, now, timeZone);
  const rules = DISCARD_AFTER_MS[type];
  const last = batch.steps[batch.steps.length - 1];
  const previous = batch.steps[batch.steps.length - 2];
  const made = type === "breast" ? "Pumped" : "Prepared";

  switch (batch.liveStatus) {
    case "room":
      return `${made} at ${w(batch.pumpedAt)}, plus ${duration(rules.freshRoom)} = ${w(last.discardBy)}.`;
    case "fridge":
      return `${made} at ${w(batch.pumpedAt)}. Fridge milk is counted from then, plus ${duration(rules.freshFridge)} = ${w(last.discardBy)}.`;
    case "freezer":
      return `Frozen at ${w(last.at)}. Best within ${BREAST_FREEZER_BEST_MONTHS} months (until ${w(batch.discardBy)}), thrown out after ${BREAST_FREEZER_ACCEPTABLE_MAX_MONTHS} months (${w(batch.hardDeadline)}).`;
    case "thawed_fridge":
      return `Thawed in the fridge at ${w(last.at)}, plus ${duration(DISCARD_AFTER_MS.breast.thawedFridge)} = ${w(last.discardBy)}.`;
    case "thawed_room":
      return `Brought to room temperature at ${w(last.at)}, plus ${duration(DISCARD_AFTER_MS.breast.thawedRoom)} = ${w(last.discardBy)}.`;
    case "warmed":
    case "leftover": {
      const windowMs = batch.liveStatus === "warmed" ? rules.warmed : rules.leftover;
      const verb = batch.liveStatus === "warmed" ? "Warmed" : "Leftover";
      const uncapped = new Date(last.at.getTime() + windowMs);
      // Warming or leftover never extends a deadline the milk already had: the earlier time wins.
      if (previous && previous.discardBy.getTime() < uncapped.getTime()) {
        return `${verb} at ${w(last.at)}; the ${durationAdjective(windowMs)} limit would end at ${w(uncapped)}, but the milk was already due at ${w(previous.discardBy)}, so the earlier time applies.`;
      }
      return `${verb} at ${w(last.at)}, plus ${duration(windowMs)} = ${w(last.discardBy)}.`;
    }
  }
}

// ---- The notice ----

/**
 * The notice for a live batch, or null once it is finished or discarded. The deadline in the headline is the batch's
 * discard-by (what is cached and what the emails use); expiry is the hard deadline, which differs only for frozen milk.
 */
export function milkNotice({ type, batch, now, timeZone }: { type: MilkType; batch: DerivedBatch; now: Date; timeZone: string }): MilkNotice | null {
  if (isTerminalStatus(batch.status)) return null;
  const remaining = batch.hardDeadline.getTime() - now.getTime();
  const why = whyText(type, batch, now, timeZone);

  if (remaining <= 0) {
    return { headline: "Discard now", detail: `It was good until ${when(batch.hardDeadline, now, timeZone)}.`, why, tone: "expired" };
  }
  const copy = copyFor(type, batch.liveStatus);
  const isSoon = remaining < SOON_MS;
  return {
    headline: `${isSoon ? "Soon: " : ""}${copy.headline(when(batch.discardBy, now, timeZone))}`,
    detail: copy.detail, why, tone: isSoon ? "soon" : "calm",
  };
}

/** The headline alone, from a row's events, for short status lines (Quick notes). Null for closed or unreadable batches. */
export function milkHeadlineFromEvents(
  type: MilkType, events: readonly TraceEvent[] | null | undefined, now: Date, timeZone: string, utcOffset: string,
): string | null {
  try {
    const batch = deriveBatch(type, liveEvents(events), utcOffset);
    return milkNotice({ type, batch, now, timeZone })?.headline ?? null;
  } catch {
    return null;
  }
}
