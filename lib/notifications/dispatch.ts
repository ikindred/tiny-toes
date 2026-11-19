// The sender core. It walks every baby member, applies that member's prefs at send time, asks each registered
// kind what is due, claims a log row BEFORE sending (so a reminder can never go out twice) and records the
// outcome. All data access and the actual send are injected, so it is tested without a database or Resend.
// This is the ONE place preferences are enforced: kinds never look at them.
import { errorText } from "../action-result.ts";
import type { EmailResult } from "../email-core.ts";
import {
  PREFERENCE_SKIP_REASONS, prefSkipReason, resolvePrefs, type NotificationKindId, type PrefsRow, type SkipReason,
} from "./prefs.ts";
import { NOTIFICATION_KINDS, type BabyData, type NotificationKind, type RenderedEmail } from "./registry.ts";
import { makeWindow, type LogKey, type TimeWindow } from "./windows.ts";

export interface Membership { userId: string; babyId: string }

export interface NotifyDeps {
  listMemberships(): Promise<Membership[]>;
  loadBabyData(babyId: string, window: TimeWindow): Promise<BabyData>;
  loadPrefs(userId: string, babyId: string): Promise<PrefsRow | null>;
  emailOf(userId: string): Promise<string | null>;
  /** Read-only check, used by dry runs. */
  isClaimed(key: LogKey): Promise<boolean>;
  /** Inserts the log row if absent (or re-opens a failed one). Returns its id, or null when someone else holds it. */
  claim(key: LogKey): Promise<string | null>;
  markResult(logId: string, result: { status: "sent" | "failed"; error?: string }): Promise<void>;
  send(to: string, message: RenderedEmail): Promise<EmailResult>;
  pause(ms: number): Promise<void>;
  appUrl: string;
  utcOffset: string;
  timeZone: string;
}

/** Resend allows about 2 requests per second, so sends are spaced out. */
export const SEND_GAP_MS = 550;

export type Outcome = "would_send" | "sent" | "failed" | "skipped";

/** One recipient's outcome for one item. Internal: reports only ever expose the grouped ReportItem. */
interface ReportEntry {
  kind: NotificationKindId | "-";
  baby: string;
  /** Human-readable dedupe key, e.g. "birthday_monthly:<baby_id>:3" */
  dedupeKey: string;
  outcome: Outcome;
  reason?: SkipReason | string;
}

/** Entries grouped by what happened to one item: how many recipients, never who. */
export interface ReportItem {
  kind: NotificationKindId | "-";
  baby: string;
  dedupeKey: string;
  outcome: Outcome;
  reason?: SkipReason | string;
  recipients: number;
}

export interface NotifyReport {
  dry: boolean;
  window: { from: string; to: string };
  counts: { sent: number; failed: number; skipped: number; wouldSend: number; skippedByPreference: number };
  items: ReportItem[];
}

const cached = <K, V>(cache: Map<K, Promise<V>>, key: K, load: () => Promise<V>): Promise<V> => {
  const existing = cache.get(key);
  if (existing) return existing;
  const created = load();
  cache.set(key, created);
  return created;
};

const defaultKeyLabel = (kind: string, refId: string, scheduledFor: Date) => `${kind}:${refId}:${scheduledFor.toISOString()}`;

function groupEntries(entries: ReportEntry[]): ReportItem[] {
  const groups = new Map<string, ReportItem>();
  for (const entry of entries) {
    const id = [entry.kind, entry.baby, entry.dedupeKey, entry.outcome, entry.reason ?? ""].join("|");
    const existing = groups.get(id);
    if (existing) existing.recipients += 1;
    else groups.set(id, { ...entry, recipients: 1 });
  }
  return [...groups.values()];
}

export async function runNotifications({ now, dry, deps, kinds = NOTIFICATION_KINDS }: {
  now: Date; dry: boolean; deps: NotifyDeps; kinds?: readonly NotificationKind[];
}): Promise<NotifyReport> {
  const window = makeWindow(now);
  const entries: ReportEntry[] = [];
  const babies = new Map<string, Promise<BabyData>>();
  const emails = new Map<string, Promise<string | null>>();

  for (const { userId, babyId } of await deps.listMemberships()) {
    let baby = `baby ${babyId.slice(0, 8)}`;
    const none = { kind: "-" as const, dedupeKey: "-" };
    try {
      const email = await cached(emails, userId, () => deps.emailOf(userId));
      if (!email) { entries.push({ ...none, baby, outcome: "skipped", reason: "no_email" }); continue; }

      const prefs = resolvePrefs(await deps.loadPrefs(userId, babyId));
      if (!prefs.emailEnabled) { entries.push({ ...none, baby, outcome: "skipped", reason: "master_off" }); continue; }

      const data = await cached(babies, babyId, () => deps.loadBabyData(babyId, window));
      baby = data.babyName;
      const env = { babyName: data.babyName, appUrl: deps.appUrl, timeZone: deps.timeZone };

      for (const kind of kinds) {
        if (!prefs[kind.prefFlag]) {
          entries.push({ kind: kind.id, baby, dedupeKey: "-", outcome: "skipped", reason: "kind_off" });
          continue;
        }
        const { items, skipped } = kind.findDue({ window, prefs, data, utcOffset: deps.utcOffset });
        for (const s of skipped) {
          entries.push({ kind: s.kind, baby, dedupeKey: defaultKeyLabel(s.kind, s.refId, s.scheduledFor), outcome: "skipped", reason: s.reason });
        }

        for (const item of items) {
          const base = { kind: item.kind, baby, dedupeKey: item.label ?? defaultKeyLabel(item.kind, item.refId, item.scheduledFor) };
          try {
            const reason = prefSkipReason(prefs, kind.prefFlag, item.dueAt, kind.appliesChangeGate !== false);
            if (reason) { entries.push({ ...base, outcome: "skipped", reason }); continue; }

            const key: LogKey = { userId, kind: item.kind, refId: item.refId, scheduledFor: item.scheduledFor };
            if (dry) {
              const isSent = await deps.isClaimed(key);
              entries.push(isSent ? { ...base, outcome: "skipped", reason: "already_sent" } : { ...base, outcome: "would_send" });
              continue;
            }

            const logId = await deps.claim(key);
            if (!logId) { entries.push({ ...base, outcome: "skipped", reason: "already_sent" }); continue; }

            try {
              const result = await deps.send(email, kind.render(item, env));
              await deps.markResult(logId, result.ok ? { status: "sent" } : { status: "failed", error: result.error });
              entries.push(result.ok ? { ...base, outcome: "sent" } : { ...base, outcome: "failed", reason: result.error });
            } catch (e) {
              await deps.markResult(logId, { status: "failed", error: errorText(e) });
              entries.push({ ...base, outcome: "failed", reason: errorText(e) });
            }
            await deps.pause(SEND_GAP_MS);
          } catch (e) {
            entries.push({ ...base, outcome: "failed", reason: errorText(e) });
          }
        }
      }
    } catch (e) {
      // One member's failure must not stop the rest of the batch.
      entries.push({ ...none, baby, outcome: "failed", reason: errorText(e) });
    }
  }

  const count = (outcome: Outcome) => entries.filter((e) => e.outcome === outcome).length;
  return {
    dry,
    window: { from: window.from.toISOString(), to: window.to.toISOString() },
    counts: {
      sent: count("sent"), failed: count("failed"), skipped: count("skipped"), wouldSend: count("would_send"),
      skippedByPreference: entries.filter((e) => e.outcome === "skipped" && PREFERENCE_SKIP_REASONS.includes(e.reason as SkipReason)).length,
    },
    items: groupEntries(entries),
  };
}
