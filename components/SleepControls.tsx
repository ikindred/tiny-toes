"use client";
import { useState } from "react";
import { Icon } from "./icons";
import { ghostBtn, inputCls } from "./ui";
import ConfirmActionButton from "./ConfirmActionButton";
import { useGuardedAction } from "./pending";
import { useNow } from "./useNow";
import { startSleep, wakeUp, deleteSleep } from "@/app/(app)/sleepActions";
import { FUTURE_SKEW_MS, discardByLabel, resolveLoggedAtInput } from "@/lib/milk-time";
import { toLocalInputValue } from "@/lib/milk";
import { formatSleepDuration, isStillSleepingPrompt, sleepMinutesInRange, type SleepRow } from "@/lib/sleep";

const primaryBtn =
  "inline-flex min-h-11 items-center gap-1.5 rounded-full bg-berry px-5 text-sm font-extrabold text-white shadow-[0_3px_0_#8f1f4c] active:translate-y-px active:shadow-none disabled:opacity-60";

/**
 * The Sleep quick action. No open session: "Start sleep". Open session: "Sleeping since 9:10 PM, 1h 20m" with
 * "Wake up". One tap uses now; "Change time" picks an earlier time. A session open over 16 hours asks "Still
 * sleeping?" with Wake up at a chosen time, or Delete. Today's total reuses the shared sleep helpers.
 */
export default function SleepControls({ open, last, today, dayStartIso, dayEndIso, timeZone }: {
  open: { id: string; started_at: string } | null;
  last: { ended_at: string; started_at: string } | null;
  today: SleepRow[];
  dayStartIso: string;
  dayEndIso: string;
  timeZone: string;
}) {
  const now = useNow();
  const { run, isPending, error } = useGuardedAction("save");
  const [isTimeOpen, setIsTimeOpen] = useState(false);
  const [customAt, setCustomAt] = useState<string | null>(null);

  const nowDate = now === null ? null : new Date(now);
  const isStill = open !== null && nowDate !== null && isStillSleepingPrompt({ started_at: open.started_at, ended_at: null }, nowDate);
  // The "Still sleeping?" prompt always shows the time picker, prefilled with now, so the wake-up time is a choice.
  const isPanelShown = isTimeOpen || isStill;
  const nowLocal = nowDate ? toLocalInputValue(nowDate, timeZone) : "";

  const todayMinutes = nowDate ? sleepMinutesInRange(today, new Date(dayStartIso), new Date(dayEndIso), nowDate) : null;

  function toggleTime() {
    if (isTimeOpen) { setIsTimeOpen(false); setCustomAt(null); return; }
    setCustomAt(toLocalInputValue(new Date(), timeZone)); // read in the click handler, never during render
    setIsTimeOpen(true);
  }

  function onTimeChange(next: string) {
    const limit = toLocalInputValue(new Date(Date.now() + FUTURE_SKEW_MS), timeZone);
    setCustomAt((previous) => resolveLoggedAtInput(previous ?? next, next, limit));
  }

  async function submit(action: (f: FormData) => Promise<{ ok: true } | { error: string }>) {
    const formData = new FormData();
    if (open) formData.set("id", open.id);
    const at = customAt ?? (isStill ? nowLocal : null);
    if (at) formData.set("at", at);
    const isOk = await run(() => action(formData));
    if (isOk) { setIsTimeOpen(false); setCustomAt(null); }
  }

  const sinceLabel = open && nowDate ? discardByLabel(new Date(open.started_at), nowDate, timeZone) : "";
  const elapsed = open && nowDate ? formatSleepDuration(nowDate.getTime() - new Date(open.started_at).getTime()) : "";

  return (
    <div className="space-y-3">
      {open ? (
        <div className="space-y-2">
          <p className="flex items-center gap-2 text-sm font-extrabold">
            <Icon name="moon" size={20} className="flex-none text-[#5b3fa6]" />
            {nowDate ? `Sleeping since ${sinceLabel}, ${elapsed}` : "Sleeping…"}
          </p>
          {isStill && (
            <p role="note" className="flex gap-2 rounded-2xl bg-butter px-3.5 py-2.5 text-[13px] font-bold leading-relaxed text-[#6b4a00]">
              <Icon name="alert" size={18} className="mt-0.5 flex-none" />
              Still sleeping? This has been open for {elapsed}. Wake up at the time below, or delete it if Start was a mistake.
            </p>
          )}
        </div>
      ) : (
        <p className="text-[13px] font-semibold text-muted">
          {last && nowDate
            ? `Last woke up at ${discardByLabel(new Date(last.ended_at), nowDate, timeZone)} (slept ${formatSleepDuration(new Date(last.ended_at).getTime() - new Date(last.started_at).getTime())})`
            : last ? "Last woke up recently" : "No sleep logged yet."}
        </p>
      )}

      {isPanelShown && (
        <label className="block space-y-1">
          <span className="text-xs font-bold text-muted">{open ? "Woke up at" : "Fell asleep at"}</span>
          <input type="datetime-local" value={customAt ?? nowLocal} onChange={(e) => onTimeChange(e.target.value)} className={inputCls} />
        </label>
      )}

      {error && <p role="alert" className="text-sm font-bold text-alert">{error}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {open ? (
          <button type="button" onClick={() => void submit(wakeUp)} disabled={isPending} className={primaryBtn}>
            <Icon name="check" size={18} />Wake up
          </button>
        ) : (
          <button type="button" onClick={() => void submit(startSleep)} disabled={isPending} className={primaryBtn}>
            <Icon name="moon" size={18} />Start sleep
          </button>
        )}
        {!isStill && (
          <button type="button" onClick={toggleTime} aria-expanded={isTimeOpen} className={`${ghostBtn} gap-1.5`}>
            <Icon name="clock" size={16} />{isTimeOpen ? "Use now" : "Change time"}
          </button>
        )}
        {isStill && open && (
          <ConfirmActionButton action={deleteSleep} data={{ id: open.id }} className={ghostBtn} confirmLabel="Delete"
            title="Delete this sleep session?" message="It will be removed and won't count in sleep totals. This can't be undone.">
            Delete
          </ConfirmActionButton>
        )}
      </div>

      {todayMinutes !== null && (
        <p className="text-[13px] font-bold text-muted">Slept today: {formatSleepDuration(todayMinutes * 60_000)}</p>
      )}
    </div>
  );
}
