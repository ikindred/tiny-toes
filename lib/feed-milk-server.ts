// Server-side glue for the optional milk on a feed note. Rules live in feed-milk.ts; this only reads and calls the functions.
import type { createClient } from "@/lib/supabase/server";
import { TZ, TZ_OFFSET, fmtLogTime } from "@/lib/baby";
import { cacheColumns, isMilkEventKind, milkStatusLabel, type LifecycleEvent } from "@/lib/milk-lifecycle";
import { milkTypeLabel, type MilkType } from "@/lib/milk";
import { nounFor, normalizeStepTime, validateStepTime } from "@/lib/milk-step-time";
import { effectiveEvents, type Correction, type StoredEvent } from "@/lib/milk-edit";
import {
  LATER_EVENTS_MESSAGE, cacheWithoutLast, milkInUseMessage, canUnlinkFeedMilk, eligibleBatches, feedMilkSummary, planFeedMilk,
  planNewMilkWithFeed, type FeedMilkChange, type FeedMilkOption,
} from "@/lib/feed-milk";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type HistoryEvent = LifecycleEvent & { id: string };

const fail = (error: { message: string } | null) => { if (error) throw new Error(error.message); };

const RPC_MESSAGES: Record<string, string> = {
  milk_changed: "This milk was just updated somewhere else. Reload and try again.",
  milk_not_found: "That milk note no longer exists.",
  feed_not_found: "This feed note no longer exists.",
  feed_already_linked: "This feed already has milk. Reload and try again.",
  milk_step_before_previous: "That time is earlier than the previous step.",
  milk_step_in_future: "Can't be in the future",
  milk_has_later_events: LATER_EVENTS_MESSAGE,
};
const rpcMessage = (error: { message: string }) => {
  const code = Object.keys(RPC_MESSAGES).find((c) => error.message.includes(c));
  return code ? RPC_MESSAGES[code] : "Couldn't save the milk for this feed. Please try again.";
};

/**
 * A batch's type and its live (non-voided) events in order, each with its id and its corrected time (corrections laid over
 * the original events), plus how many corrections exist (an edit refuses if someone else edited meanwhile).
 */
export async function loadMilkHistory(supabase: Supabase, milkId: string): Promise<{ type: MilkType; events: HistoryEvent[]; correctionCount: number }> {
  const [batch, rows, corrections] = await Promise.all([
    supabase.from("quick_logs").select("milk_type").eq("id", milkId).eq("kind", "milk").maybeSingle(),
    supabase.from("milk_events").select("id,kind,at,seq,voided_at").eq("milk_id", milkId).is("voided_at", null)
      .order("seq", { ascending: true }),
    supabase.from("milk_corrections").select("target_event_id,changes,seq").eq("milk_id", milkId).order("seq", { ascending: true }),
  ]);
  fail(batch.error); fail(rows.error); fail(corrections.error);
  const type = batch.data?.milk_type;
  if (type !== "breast" && type !== "formula") throw new Error("This milk note no longer exists.");
  const events = effectiveEvents((rows.data ?? []) as StoredEvent[], (corrections.data ?? []) as Correction[]).map((row) => {
    if (!isMilkEventKind(row.kind)) throw new Error("This milk note has an unknown step.");
    return { id: row.id, kind: row.kind, at: new Date(row.at) };
  });
  return { type: type as MilkType, events, correctionCount: corrections.data?.length ?? 0 };
}

interface FeedLink { batchId: string | null; eventId: string | null; loggedAt: Date }

async function loadFeedLink(supabase: Supabase, feedId: string): Promise<FeedLink> {
  const { data, error } = await supabase.from("quick_logs").select("milk_batch_id,milk_event_id,logged_at")
    .eq("id", feedId).eq("kind", "feed").maybeSingle();
  fail(error);
  if (!data) throw new Error("This feed note no longer exists.");
  return { batchId: data.milk_batch_id, eventId: data.milk_event_id, loggedAt: new Date(data.logged_at) };
}

/** Removes a feed's link (voiding its milk event) when allowed. Returns false when later steps block it. */
async function unlinkIfAllowed(supabase: Supabase, feedId: string, link: FeedLink): Promise<boolean> {
  if (!link.batchId || !link.eventId) return true;
  const history = await loadMilkHistory(supabase, link.batchId);
  if (!canUnlinkFeedMilk(history.events.map((e) => e.id), link.eventId)) return false;
  const { error } = await supabase.rpc("feed_unlink_milk", {
    p_feed: feedId, p_cache: cacheWithoutLast(history.type, history.events, TZ_OFFSET),
  });
  if (error) throw new Error(rpcMessage(error));
  return true;
}

const MINUTE_MS = 60_000;
const sameMinute = (a: Date, b: Date) => Math.floor(a.getTime() / MINUTE_MS) === Math.floor(b.getTime() / MINUTE_MS);

/**
 * Applies the picker's choice to a feed. Everything is validated before the first write, so a rule failure throws and
 * nothing changes. Returns `{ blocked }` (and changes nothing) when the feed's current milk has later steps.
 */
export async function saveFeedMilk(
  supabase: Supabase, feedId: string, change: FeedMilkChange, feedAt: Date,
  resolvePumpedAt: (local: string) => Date,
): Promise<{ blocked?: string }> {
  const now = new Date();
  const link = await loadFeedLink(supabase, feedId);
  if (change.mode === "untouched") {
    if (link.batchId && !sameMinute(link.loggedAt, feedAt)) {
      throw new Error("This feed's milk is recorded at its time. Remove the milk first if you need to change the time.");
    }
    return {};
  }

  if (link.eventId && link.batchId) {
    const linked = await loadMilkHistory(supabase, link.batchId);
    if (!canUnlinkFeedMilk(linked.events.map((e) => e.id), link.eventId)) return { blocked: LATER_EVENTS_MESSAGE };
  }
  if (change.mode === "none") {
    await unlinkIfAllowed(supabase, feedId, link);
    return {};
  }

  // Plan the new link first (against the batch as it will be after any unlink), so nothing is written on a rule failure.
  let apply: { batch: string | null; newBatch: unknown; expectedLast: string | null; cache: unknown; summary: string };
  // The feed's time must follow the batch's last step (equal is fine) and not be in the future: same wording as the picker.
  const checkedFeedAt = (previous: { kind: LifecycleEvent["kind"]; at: Date; type: MilkType } | null): Date => {
    const at = normalizeStepTime(feedAt, previous);
    const check = validateStepTime({ at, previous, now, timeZone: TZ });
    if (!check.ok) throw new Error(check.message);
    return at;
  };
  let finalFeedAt = feedAt;
  if (change.mode === "new") {
    const pumpedAt = resolvePumpedAt(change.pumpedLocal);
    const pumpedCheck = validateStepTime({ at: pumpedAt, previous: null, now, timeZone: TZ });
    if (!pumpedCheck.ok) throw new Error(pumpedCheck.message);
    finalFeedAt = checkedFeedAt({ kind: "pumped", at: pumpedAt, type: change.type });
    const plan = planNewMilkWithFeed({
      type: change.type, location: change.location, pumpedAt,
      outcome: change.outcome, feedAt: finalFeedAt, now, utcOffset: TZ_OFFSET,
    });
    apply = {
      batch: null, expectedLast: null, cache: cacheColumns(plan.batch), summary: feedMilkSummary(change.type, change.outcome),
      newBatch: {
        type: change.type, logged_at: plan.events[0].at.toISOString(),
        events: plan.events.map((e) => ({ kind: e.kind, at: e.at.toISOString() })),
      },
    };
  } else {
    const history = await loadMilkHistory(supabase, change.batchId);
    const live = change.batchId === link.batchId ? history.events.slice(0, -1) : history.events;
    const last = live.at(-1);
    finalFeedAt = checkedFeedAt(last ? { kind: last.kind, at: last.at, type: history.type } : null);
    const batch = planFeedMilk(history.type, live, change.outcome, finalFeedAt, now, TZ_OFFSET);
    apply = {
      batch: change.batchId, newBatch: null, expectedLast: live.at(-1)?.id ?? null, cache: cacheColumns(batch),
      summary: feedMilkSummary(history.type, change.outcome),
    };
  }

  await unlinkIfAllowed(supabase, feedId, link);
  const { error } = await supabase.rpc("feed_apply_milk", {
    p_feed: feedId, p_feed_at: finalFeedAt.toISOString(), p_batch: apply.batch, p_new: apply.newBatch,
    p_outcome: change.outcome, p_expected_last: apply.expectedLast, p_cache: apply.cache, p_summary: apply.summary,
  });
  if (error) throw new Error(rpcMessage(error));
  return {};
}

/**
 * Before deleting a quick log. A feed that used milk gives it back first (its milk event is voided, refused if the milk
 * has moved on). A milk batch that feed notes still point at is refused, so no feed is left with a dangling link.
 */
export async function checkMilkLinksBeforeDelete(supabase: Supabase, id: string): Promise<void> {
  const { data, error } = await supabase.from("quick_logs").select("kind,milk_batch_id,milk_event_id,logged_at").eq("id", id).maybeSingle();
  fail(error);
  if (!data) return;
  if (data.kind === "milk") {
    const { count, error: countError } = await supabase.from("quick_logs").select("id", { count: "exact", head: true })
      .eq("milk_batch_id", id);
    fail(countError);
    if (count) throw new Error(milkInUseMessage(count));
    return;
  }
  if (!data.milk_event_id) return;
  const link = { batchId: data.milk_batch_id as string | null, eventId: data.milk_event_id as string, loggedAt: new Date(data.logged_at) };
  if (!(await unlinkIfAllowed(supabase, id, link))) throw new Error(LATER_EVENTS_MESSAGE);
}

const OPEN_BATCH_LIMIT = 50;

/** The usable batches for a feed at `feedAt`, formatted for the list. */
export async function listFeedMilkOptions(supabase: Supabase, babyId: string, feedAt: Date): Promise<FeedMilkOption[]> {
  const { data, error } = await supabase.from("quick_logs")
    .select("id,milk_type,milk_events!milk_id(id,kind,at,voided_at,seq), milk_corrections!milk_id(target_event_id,changes,seq)")
    .eq("baby_id", babyId).eq("kind", "milk").is("milk_closed_at", null)
    .order("discard_by", { ascending: true }).limit(OPEN_BATCH_LIMIT);
  fail(error);
  const batches = (data ?? []).flatMap((row) => {
    const type = row.milk_type;
    if (type !== "breast" && type !== "formula") return [];
    const events = effectiveEvents((row.milk_events ?? []) as StoredEvent[], (row.milk_corrections ?? []) as Correction[])
      .filter((e) => isMilkEventKind(e.kind))
      .map((e) => ({ kind: e.kind as LifecycleEvent["kind"], at: new Date(e.at) }));
    return [{ id: row.id as string, type: type as MilkType, events }];
  });
  return eligibleBatches(batches, feedAt, TZ_OFFSET).map(({ id, type, batch }) => ({
    id,
    label: `${milkTypeLabel(type)} · ${milkStatusLabel(batch.status)}`,
    detail: `Discard by ${fmtLogTime(batch.discardBy.toISOString())}`,
    lastAt: batch.steps[batch.steps.length - 1].at.toISOString(),
    lastLabel: nounFor(batch.steps[batch.steps.length - 1].kind, type),
  }));
}
