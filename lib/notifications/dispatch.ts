// The sender core. It walks every baby member, applies that member's prefs at send time, asks each registered
// kind what is due, claims a log row BEFORE sending (so a reminder can never go out twice) and records the
// outcome. All data access and the actual send are injected, so it is tested without a database or Resend.
import { maskEmail } from "../invite-shared.ts";
import { errorText } from "../action-result.ts";
import type { EmailResult } from "../email-core.ts";
import { prefSkipReason, resolvePrefs, type NotificationKindId, type PrefsRow, type SkipReason } from "./prefs.ts";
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

export interface ReportEntry {
  /** Masked email; never a full address. */
  recipient: string;
  kind: NotificationKindId | "-";
  refId: string;
  scheduledFor: string | null;
  outcome: Outcome;
  reason?: SkipReason | string;
}

export interface NotifyReport {
  dry: boolean;
  window: { from: string; to: string };
  counts: { sent: number; failed: number; skipped: number; wouldSend: number };
  entries: ReportEntry[];
}

const cached = <K, V>(cache: Map<K, Promise<V>>, key: K, load: () => Promise<V>): Promise<V> => {
  const existing = cache.get(key);
  if (existing) return existing;
  const created = load();
  cache.set(key, created);
  return created;
};

export async function runNotifications({ now, dry, deps, kinds = NOTIFICATION_KINDS }: {
  now: Date; dry: boolean; deps: NotifyDeps; kinds?: readonly NotificationKind[];
}): Promise<NotifyReport> {
  const window = makeWindow(now);
  const entries: ReportEntry[] = [];
  const babies = new Map<string, Promise<BabyData>>();
  const emails = new Map<string, Promise<string | null>>();

  for (const { userId, babyId } of await deps.listMemberships()) {
    let recipient = `user ${userId.slice(0, 8)}`;
    try {
      const email = await cached(emails, userId, () => deps.emailOf(userId));
      if (!email) {
        entries.push({ recipient, kind: "-", refId: "-", scheduledFor: null, outcome: "skipped", reason: "no_email" });
        continue;
      }
      recipient = maskEmail(email);
      const prefs = resolvePrefs(await deps.loadPrefs(userId, babyId));
      if (!prefs.emailEnabled) {
        entries.push({ recipient, kind: "-", refId: "-", scheduledFor: null, outcome: "skipped", reason: "master_off" });
        continue;
      }

      const data = await cached(babies, babyId, () => deps.loadBabyData(babyId, window));
      const env = { babyName: data.babyName, appUrl: deps.appUrl, timeZone: deps.timeZone };

      for (const kind of kinds) {
        if (!prefs[kind.prefFlag]) {
          entries.push({ recipient, kind: kind.id, refId: "-", scheduledFor: null, outcome: "skipped", reason: "kind_off" });
          continue;
        }
        const { items, skipped } = kind.findDue({ window, prefs, data, utcOffset: deps.utcOffset });
        for (const s of skipped) {
          entries.push({ recipient, kind: s.kind, refId: s.refId, scheduledFor: s.scheduledFor.toISOString(), outcome: "skipped", reason: s.reason });
        }

        for (const item of items) {
          const base = { recipient, kind: item.kind, refId: item.refId, scheduledFor: item.scheduledFor.toISOString() };
          try {
            const reason = prefSkipReason(prefs, kind.prefFlag, item.dueAt);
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
      entries.push({ recipient, kind: "-", refId: "-", scheduledFor: null, outcome: "failed", reason: errorText(e) });
    }
  }

  const count = (outcome: Outcome) => entries.filter((e) => e.outcome === outcome).length;
  return {
    dry,
    window: { from: window.from.toISOString(), to: window.to.toISOString() },
    counts: { sent: count("sent"), failed: count("failed"), skipped: count("skipped"), wouldSend: count("would_send") },
    entries,
  };
}
