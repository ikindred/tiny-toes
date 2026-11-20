"use client";
import { useMemo, useState, type FormEvent } from "react";
import LogSheet from "./LogSheet";
import ImpactConfirm from "./ImpactConfirm";
import { Icon } from "./icons";
import { Field, inputCls } from "./ui";
import { useGuardedAction } from "./pending";
import { useNow } from "./useNow";
import { editMilkStepTime } from "@/app/(app)/milkEditActions";
import { toLocalInputValue, type MilkType } from "@/lib/milk";
import { planStepEdit, type EffectiveEvent } from "@/lib/milk-edit";
import { localRangeError, nounFor } from "@/lib/milk-step-time";
import { localInputToDate } from "@/lib/sleep";
import type { MilkEventKind } from "@/lib/milk-lifecycle";

/** Correct the time of one step. It must stay after the step before it, before the step after it, and not in the future. */
export default function MilkStepEdit({ milkId, type, events, eventId, timeZone, utcOffset, onClose }: {
  milkId: string; type: MilkType; events: EffectiveEvent[]; eventId: string; timeZone: string; utcOffset: string; onClose: () => void;
}) {
  const index = events.findIndex((e) => e.id === eventId);
  const event = events[index];
  const initial = toLocalInputValue(new Date(event.at), timeZone);
  const { run, isPending, error } = useGuardedAction("save");
  const now = useNow();
  const [value, setValue] = useState(initial);
  const [isConfirming, setIsConfirming] = useState(false);
  const nowLocal = now === null ? "" : toLocalInputValue(new Date(now), timeZone);

  const previous = index > 0 ? events[index - 1] : null;
  const next = events[index + 1];
  const minLocal = previous ? toLocalInputValue(new Date(previous.at), timeZone) : null;
  const nextLocal = next ? toLocalInputValue(new Date(next.at), timeZone) : null;
  const maxLocal = nextLocal && (!nowLocal || nextLocal < nowLocal) ? nextLocal : nowLocal;

  const rangeError = localRangeError(value, { min: previous && minLocal ? { local: minLocal, label: nounFor(previous.kind as MilkEventKind, type) } : null, maxLocal });
  const plan = useMemo(() => {
    if (now === null || !value) return null;
    return planStepEdit({ events, eventId, newAt: localInputToDate(value, utcOffset), type, ctx: { now: new Date(now), timeZone, utcOffset } });
  }, [now, value, events, eventId, type, timeZone, utcOffset]);
  const planError = plan && !plan.ok ? plan.message : null;
  const isReady = plan !== null && plan.ok && plan.plan.isChanged && !rangeError;
  const impact = plan && plan.ok ? plan.plan.impact : null;

  async function save() {
    const formData = new FormData();
    formData.set("id", milkId);
    formData.set("event_id", eventId);
    formData.set("at", value);
    if (await run(() => editMilkStepTime(formData))) onClose();
  }

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!isReady) return;
    if (impact && !isConfirming) { setIsConfirming(true); return; }
    void save();
  }

  return (
    <LogSheet title="Edit time" icon={<Icon name="clock" size={22} />} onClose={onClose} onSubmit={onSubmit} isSaving={isPending} error={error}>
      <Field label={`When did ${nounFor(event.kind as MilkEventKind, type).toLowerCase()} happen?`}>
        <input type="datetime-local" required value={value} min={minLocal ?? undefined} max={maxLocal || undefined} aria-invalid={Boolean(rangeError || planError)}
          onChange={(e) => { setValue(e.target.value); setIsConfirming(false); }} className={`${inputCls} min-w-0`} />
      </Field>
      {(rangeError || planError) && <p role="alert" className="-mt-2 text-xs font-bold text-alert">{rangeError ?? planError}</p>}
      <p className="text-xs font-semibold text-muted">The old time stays in the history, marked as edited.</p>
      {isConfirming && impact && <ImpactConfirm text={impact} isBusy={isPending} onConfirm={() => void save()} onCancel={() => setIsConfirming(false)} />}
    </LogSheet>
  );
}
