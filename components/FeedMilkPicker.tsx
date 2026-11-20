"use client";
import { useEffect, useId, useRef, useState } from "react";
import { loadFeedMilkOptions } from "@/app/(app)/actions";
import { Field, inputCls } from "./ui";
import { useNow } from "./useNow";
import { localRangeError, type LocalMin } from "@/lib/milk-step-time";
import { MILK_TYPES, milkTypeLabel, toLocalInputValue, type MilkType } from "@/lib/milk";
import type { FeedMilkOption, FeedMilkOutcome } from "@/lib/feed-milk";

type Choice = "keep" | "none" | "new" | `batch:${string}`;
const LOCATIONS = [["room", "Room"], ["fridge", "Fridge"], ["freezer", "Freezer"]] as const;
const chip = "inline-flex min-h-11 cursor-pointer items-center rounded-full border-2 px-4 text-[13px] font-bold";
const on = "border-berry bg-blush text-berry-ink";
const off = "border-edge bg-white text-muted";

/**
 * Optional "Milk used" row inside a feed's edit form. Collapsed by default and submits nothing extra until it is used,
 * so a feed saved without touching it behaves exactly as before. The batch list loads only when the row is opened.
 * Nothing is created here: the choice rides along with the form and is applied when the feed is saved.
 */
export default function FeedMilkPicker({ linkedSummary, timeZone, feedTime, onMinChange }: {
  linkedSummary: string | null; timeZone: string;
  /** The feed's time (datetime-local): the list shows the batches usable at that time, and reloads when it changes */
  feedTime: string;
  /** The earliest time this choice allows for the feed (the batch's last step, or the new milk's pumped time), or null */
  onMinChange: (min: LocalMin | null) => void;
}) {
  const baseId = useId();
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const now = useNow();
  const nowLocal = now === null ? "" : toLocalInputValue(new Date(now), timeZone);
  // "No milk / skip" leaves an unlinked feed untouched, and removes the milk from a linked one.
  const skipChoice: Choice = linkedSummary ? "none" : "keep";
  const [choice, setChoice] = useState<Choice>("keep");
  const [options, setOptions] = useState<FeedMilkOption[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<FeedMilkOutcome>("finished");
  const [newType, setNewType] = useState<MilkType>("breast");
  const [newLocation, setNewLocation] = useState<"room" | "fridge" | "freezer">("room");
  const [pumpedAt, setPumpedAt] = useState(() => toLocalInputValue(new Date(), timeZone));

  const showOutcome = choice !== "keep" && choice !== "none";
  const isSkipped = choice === skipChoice || (choice === "keep" && !linkedSummary);

  // Load the usable batches when the row is opened, and again if the feed's time changes (a batch may no longer fit).
  useEffect(() => {
    if (!isOpen || !feedTime) return;
    let isCancelled = false;
    void loadFeedMilkOptions(feedTime).then((result) => {
      if (isCancelled) return;
      if ("error" in result) { setLoadError(result.error); return; }
      setLoadError(null);
      setOptions(result.options);
      // A chosen batch that no longer fits at the new time goes back to "no milk".
      setChoice((current) => (current.startsWith("batch:") && !result.options.some((o) => `batch:${o.id}` === current) ? skipChoice : current));
    });
    return () => { isCancelled = true; };
  }, [isOpen, feedTime, skipChoice]);

  // Tell the form the earliest time the feed may have: not before the batch's last step, or the new milk's pumped time.
  useEffect(() => {
    const batch = choice.startsWith("batch:") ? options?.find((o) => `batch:${o.id}` === choice) : undefined;
    if (batch) onMinChange({ local: toLocalInputValue(new Date(batch.lastAt), timeZone), label: batch.lastLabel });
    else if (choice === "new") onMinChange({ local: pumpedAt, label: newType === "formula" ? "Prepared" : "Pumped" });
    else onMinChange(null);
  }, [choice, options, pumpedAt, newType, timeZone, onMinChange]);

  const pumpedError = choice === "new" ? localRangeError(pumpedAt, { min: null, maxLocal: nowLocal }) : null;

  const radio = (value: Choice, label: string, detail?: string) => (
    <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-2xl border-2 border-edge bg-white px-3 py-2 has-[:checked]:border-berry has-[:checked]:bg-blush">
      <input type="radio" checked={choice === value} onChange={() => setChoice(value)} className="size-4 accent-berry" />
      <span className="min-w-0 text-sm font-bold">{label}{detail && <span className="block text-xs font-semibold text-muted">{detail}</span>}</span>
    </label>
  );

  return (
    <details ref={detailsRef} onToggle={() => setIsOpen(detailsRef.current?.open ?? false)}>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-full border-2 border-edge bg-ground px-4 text-[13px] font-bold text-muted">
        Milk used{linkedSummary ? ` · ${linkedSummary}` : " (optional)"}
      </summary>
      <div className="mt-3 space-y-2">
        {/* Sent only when milk is involved; an untouched, unlinked feed submits nothing extra. */}
        {(choice !== "keep" || linkedSummary) && (
          <>
            <input type="hidden" name="milk_field" value="1" />
            <input type="hidden" name="milk_choice" value={choice} />
          </>
        )}
        {showOutcome && <input type="hidden" name="milk_outcome" value={outcome} />}
        {choice === "new" && (
          <>
            <input type="hidden" name="new_milk_type" value={newType} />
            <input type="hidden" name="new_milk_location" value={newLocation} />
            <input type="hidden" name="new_milk_pumped_at" value={pumpedAt} />
          </>
        )}
        {linkedSummary && radio("keep", `Keep: ${linkedSummary}`)}
        {radio(skipChoice, linkedSummary ? "Remove the milk from this feed" : "No milk / skip")}
        {loadError && <p role="alert" className="text-sm font-semibold text-berry-ink">{loadError}</p>}
        {!options && !loadError && <p className="text-sm font-semibold text-muted">Loading milk…</p>}
        {options?.map((o) => radio(`batch:${o.id}`, o.label, o.detail))}
        {options && radio("new", "New milk (not in the list)")}

        {choice === "new" && (
          <div className="space-y-3 rounded-2xl bg-ground p-3">
            <div role="group" aria-label="Milk type" className="flex flex-wrap gap-2">
              {MILK_TYPES.map((t) => (
                <button key={t} type="button" aria-pressed={newType === t} onClick={() => setNewType(t)} className={`${chip} ${newType === t ? on : off}`}>
                  {milkTypeLabel(t)}
                </button>
              ))}
            </div>
            <Field label={newType === "formula" ? "Time prepared" : "Time pumped"}>
              <input type="datetime-local" required value={pumpedAt} max={nowLocal || undefined} aria-invalid={pumpedError !== null}
                onChange={(e) => setPumpedAt(e.target.value)} className={inputCls} />
            </Field>
            {pumpedError && <p role="alert" className="-mt-2 text-xs font-bold text-alert">{pumpedError}</p>}
            <div role="group" aria-label="Where it is kept" className="flex flex-wrap gap-2">
              {LOCATIONS.filter(([value]) => !(newType === "formula" && value === "freezer")).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={newLocation === value} onClick={() => setNewLocation(value)} className={`${chip} ${newLocation === value ? on : off}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}

        {showOutcome && (
          <div role="group" aria-labelledby={`${baseId}-outcome`} className="flex flex-wrap items-center gap-2">
            <span id={`${baseId}-outcome`} className="text-[13px] font-bold text-muted">After this feed</span>
            {(["finished", "leftover"] as const).map((value) => (
              <button key={value} type="button" aria-pressed={outcome === value} onClick={() => setOutcome(value)} className={`${chip} ${outcome === value ? on : off}`}>
                {value === "finished" ? "Finished" : "Leftover"}
              </button>
            ))}
          </div>
        )}
        {!isSkipped && showOutcome && <p className="text-xs font-semibold text-muted">Recorded at the feed&apos;s time when you save.</p>}
      </div>
    </details>
  );
}
