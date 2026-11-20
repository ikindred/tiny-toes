"use server";
import { revalidatePath } from "next/cache";
import { requireBabyFresh as requireBaby, TZ, TZ_OFFSET } from "@/lib/baby";
import { loadMilkHistory } from "@/lib/feed-milk-server";
import { cacheColumns } from "@/lib/milk-lifecycle";
import { effectiveEvents, parseAmount, planBatchEdit, planStepEdit, type BatchValues, type EditPlan, type StoredEvent } from "@/lib/milk-edit";
import { localInputToDate } from "@/lib/sleep";
import type { MilkResult } from "@/lib/milk";

type Supabase = Awaited<ReturnType<typeof requireBaby>>["supabase"];

const field = (f: FormData, name: string): string | null => {
  const value = f.get(name);
  return typeof value === "string" ? value.trim() : null;
};

const RPC_MESSAGES: Record<string, string> = {
  milk_changed: "This milk was just edited somewhere else. Reload and try again.",
  milk_not_found: "This milk note no longer exists, or you can't edit it.",
  milk_step_before_previous: "That time is earlier than the previous step.",
  milk_step_in_future: "Can't be in the future",
  milk_bad_type: "Choose breast milk or formula.",
};
const rpcMessage = (error: { message: string }): string => {
  const code = Object.keys(RPC_MESSAGES).find((c) => error.message.includes(c));
  return code ? RPC_MESSAGES[code] : "Couldn't save the changes. Please try again.";
};

/** Feeds don't record an amount yet, so nothing has been taken from a batch's amount. When they do, this is the sum. */
const fedAmountOf = async (): Promise<number> => 0;

async function loadCurrent(supabase: Supabase, id: string): Promise<{ values: BatchValues; events: ReturnType<typeof effectiveEvents>; correctionCount: number }> {
  const [{ data: row, error }, history] = await Promise.all([
    supabase.from("quick_logs").select("milk_type,milk_amount,milk_unit,note").eq("id", id).eq("kind", "milk").maybeSingle(),
    loadMilkHistory(supabase, id),
  ]);
  if (error || !row) throw new Error(RPC_MESSAGES.milk_not_found);
  const events = effectiveEvents(
    history.events.map((e) => ({ id: e.id, kind: e.kind, at: e.at.toISOString() }) as StoredEvent), [],
  );
  return {
    values: { type: row.milk_type, amount: row.milk_amount === null ? null : Number(row.milk_amount), unit: row.milk_unit, note: row.note },
    events, correctionCount: history.correctionCount,
  };
}

/** Writes an edit plan through the one function that appends the corrections and refreshes the cache together. */
async function apply(supabase: Supabase, id: string, expected: number, plan: EditPlan, details: BatchValues & { loggedAt: string | null }) {
  const { error } = await supabase.rpc("milk_apply_edit", {
    p_milk: id, p_expected_corrections: expected,
    p_details: { type: details.type, amount: details.amount, unit: details.unit, note: details.note, logged_at: details.loggedAt },
    p_changes: plan.changes,
    p_shifts: plan.shifts.map((s) => ({ event_id: s.eventId, old_at: s.oldAt, new_at: s.newAt })),
    p_cache: cacheColumns(plan.batch),
  });
  if (error) throw new Error(rpcMessage(error));
  revalidatePath("/"); revalidatePath("/quick");
}

/** Edits a batch's details (type, amount, unit, note) and optionally its time pumped. History is only ever appended to. */
export async function editMilkBatch(f: FormData): Promise<MilkResult> {
  const { supabase } = await requireBaby();
  try {
    const id = field(f, "id");
    if (!id) throw new Error("Missing milk id.");
    const type = field(f, "type");
    if (type !== "breast" && type !== "formula") throw new Error("Choose breast milk or formula.");
    const { amount, unit } = parseAmount(field(f, "amount") ?? "", field(f, "unit"));
    const note = field(f, "note") || null;
    const pumpedLocal = field(f, "pumped_at");

    const current = await loadCurrent(supabase, id);
    const result = planBatchEdit({
      events: current.events, current: current.values, next: { type, amount, unit, note },
      nextPumpedAt: pumpedLocal ? localInputToDate(pumpedLocal, TZ_OFFSET) : null,
      ctx: { now: new Date(), timeZone: TZ, utcOffset: TZ_OFFSET }, fedAmount: await fedAmountOf(),
    });
    if (!result.ok) throw new Error(result.message);
    if (!result.plan.isChanged) return { ok: true };
    await apply(supabase, id, current.correctionCount, result.plan, result.plan.details);
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Something went wrong." };
  }
}

/** Corrects the time of one step (never the pumped time, which is part of the batch edit). */
export async function editMilkStepTime(f: FormData): Promise<MilkResult> {
  const { supabase } = await requireBaby();
  try {
    const id = field(f, "id");
    const eventId = field(f, "event_id");
    const atLocal = field(f, "at");
    if (!id || !eventId || !atLocal) throw new Error("Missing details.");

    const current = await loadCurrent(supabase, id);
    const result = planStepEdit({
      events: current.events, eventId, newAt: localInputToDate(atLocal, TZ_OFFSET), type: current.values.type,
      ctx: { now: new Date(), timeZone: TZ, utcOffset: TZ_OFFSET },
    });
    if (!result.ok) throw new Error(result.message);
    if (!result.plan.isChanged) return { ok: true };
    await apply(supabase, id, current.correctionCount, result.plan, { ...current.values, loggedAt: null });
    return { ok: true };
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Something went wrong." };
  }
}
