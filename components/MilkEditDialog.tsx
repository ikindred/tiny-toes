"use client";
import { useMemo, useState, type FormEvent } from "react";
import LogSheet from "./LogSheet";
import ImpactConfirm from "./ImpactConfirm";
import { Icon } from "./icons";
import { Field, inputCls } from "./ui";
import { useGuardedAction } from "./pending";
import { useNow } from "./useNow";
import { editMilkBatch } from "@/app/(app)/milkEditActions";
import { MILK_TYPES, clockLabel, milkTypeLabel, toLocalInputValue, type MilkType } from "@/lib/milk";
import { AMOUNT_UNITS, parseAmount, planBatchEdit, type AmountUnit, type EffectiveEvent } from "@/lib/milk-edit";
import { localRangeError } from "@/lib/milk-step-time";
import { localInputToDate } from "@/lib/sleep";

export interface MilkDetails { amount: number | null; unit: string | null; note: string | null; loggedAt: string }

const chip = (on: boolean) =>
  `inline-flex min-h-11 items-center rounded-full border-2 px-4 text-[13px] font-bold ${on ? "border-berry bg-berry text-white" : "border-edge bg-white text-ink"}`;

/**
 * Edit a batch: type, amount, notes and the time pumped. Save stays off until something changed and the change is valid;
 * a change to the use-by time or status is shown first and needs a confirm. Storage is changed with a normal next step.
 * Nothing is overwritten: the change is appended as a correction.
 */
export default function MilkEditDialog({ milkId, type, details, events, timeZone, utcOffset, onClose }: {
  milkId: string; type: MilkType; details: MilkDetails; events: EffectiveEvent[]; timeZone: string; utcOffset: string; onClose: () => void;
}) {
  const initialPumped = toLocalInputValue(new Date(details.loggedAt), timeZone);
  const { run, isPending, error } = useGuardedAction("save");
  const now = useNow();
  const [typeValue, setTypeValue] = useState<MilkType>(type);
  const [amountText, setAmountText] = useState(details.amount === null ? "" : String(details.amount));
  const [unit, setUnit] = useState<AmountUnit>((details.unit as AmountUnit | null) ?? "ml");
  const [note, setNote] = useState(details.note ?? "");
  const [pumpedLocal, setPumpedLocal] = useState(initialPumped);
  const [isConfirming, setIsConfirming] = useState(false);
  const nowLocal = now === null ? "" : toLocalInputValue(new Date(now), timeZone);

  // What the edit would do, recomputed as the fields change; null until the clock is known.
  const outcome = useMemo(() => {
    if (now === null) return null;
    let parsed: { amount: number | null; unit: AmountUnit | null };
    try { parsed = parseAmount(amountText, unit); } catch (e) { return { ok: false as const, field: "amount" as const, message: (e as Error).message }; }
    const result = planBatchEdit({
      events, current: { type, amount: details.amount, unit: (details.unit as AmountUnit | null) ?? null, note: details.note },
      next: { type: typeValue, amount: parsed.amount, unit: parsed.unit, note: note.trim() || null },
      nextPumpedAt: pumpedLocal !== initialPumped && pumpedLocal ? localInputToDate(pumpedLocal, utcOffset) : null,
      ctx: { now: new Date(now), timeZone, utcOffset },
    });
    return result.ok ? result : { ok: false as const, field: "time" as const, message: result.message };
  }, [now, amountText, unit, typeValue, note, pumpedLocal, initialPumped, events, type, details, timeZone, utcOffset]);

  const pumpedError = pumpedLocal !== initialPumped ? localRangeError(pumpedLocal, { min: null, maxLocal: nowLocal }) : null;
  const amountError = outcome && !outcome.ok && outcome.field === "amount" ? outcome.message : null;
  const otherError = outcome && !outcome.ok && outcome.field === "time" ? outcome.message : null;
  const isReady = outcome !== null && outcome.ok && outcome.plan.isChanged && !pumpedError;
  const impact = outcome && outcome.ok ? outcome.plan.impact : null;

  async function save() {
    const formData = new FormData();
    formData.set("id", milkId);
    formData.set("type", typeValue);
    formData.set("amount", amountText);
    formData.set("unit", unit);
    formData.set("note", note);
    if (pumpedLocal !== initialPumped) formData.set("pumped_at", pumpedLocal);
    if (await run(() => editMilkBatch(formData))) onClose();
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isReady) return;
    if (impact && !isConfirming) { setIsConfirming(true); return; }
    void save();
  }

  return (
    <LogSheet title="Edit milk" icon={<Icon name="edit" size={22} />} onClose={onClose} onSubmit={onSubmit} isSaving={isPending} error={error}>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-xs font-bold text-muted">Milk</legend>
        <div className="flex flex-wrap gap-2">
          {MILK_TYPES.map((t) => (
            <button key={t} type="button" aria-pressed={typeValue === t} onClick={() => { setTypeValue(t); setIsConfirming(false); }} className={chip(typeValue === t)}>
              {milkTypeLabel(t)}
            </button>
          ))}
        </div>
      </fieldset>

      <Field label={clockLabel(typeValue, "fresh", "room")}>
        <input type="datetime-local" required value={pumpedLocal} max={nowLocal || undefined} aria-invalid={Boolean(pumpedError || otherError)}
          onChange={(e) => { setPumpedLocal(e.target.value); setIsConfirming(false); }} className={`${inputCls} min-w-0`} />
      </Field>
      {(pumpedError || otherError) && <p role="alert" className="-mt-2 text-xs font-bold text-alert">{pumpedError ?? otherError}</p>}

      <div className="grid grid-cols-[1fr_auto] items-end gap-3">
        <Field label="Amount (optional)">
          <input inputMode="decimal" value={amountText} onChange={(e) => { setAmountText(e.target.value); setIsConfirming(false); }}
            aria-invalid={Boolean(amountError)} className={`${inputCls} min-w-0`} placeholder="120" />
        </Field>
        <select aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value as AmountUnit)} className={`${inputCls} w-24`}>
          {AMOUNT_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </div>
      {amountError && <p role="alert" className="-mt-2 text-xs font-bold text-alert">{amountError}</p>}

      <Field label="Note (optional)">
        <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="Left side, shaken well…" />
      </Field>
      <p className="text-xs font-semibold text-muted">To change where it is kept, use a step (Move to fridge, Freeze…). Your changes are added to the history, nothing is overwritten.</p>

      {isConfirming && impact && (
        <ImpactConfirm text={impact} isBusy={isPending} onConfirm={() => void save()} onCancel={() => setIsConfirming(false)} />
      )}
      {!isReady && outcome?.ok && !outcome.plan.isChanged && <p className="text-xs font-semibold text-muted">Change something to save.</p>}
    </LogSheet>
  );
}
