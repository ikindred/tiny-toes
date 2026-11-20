"use client";
import { useState } from "react";
import { Icon } from "./icons";
import { Field, inputCls } from "./ui";
import { FUTURE_SKEW_MS, resolveLoggedAtInput } from "@/lib/milk-time";
import { toLocalInputValue } from "@/lib/milk";
import { canAddPhoto, photoCounterText, planSelection } from "@/lib/photo-limit";

const CHIP = "inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-2 px-4 text-[13px] font-bold";

/**
 * The time of a log. A compact "Now" chip (or the saved time when editing) that expands to a picker. The hidden input
 * carries the value for the milk picker; the dialog decides what is sent, so an untouched "Now" is left to the server.
 */
export function TimeField({ label, value, isEdit, onChange, timeZone, min, error }: {
  label: string; value: string; isEdit: boolean; onChange: (next: string) => void; timeZone: string;
  /** The earliest allowed time (local datetime-local value), e.g. the milk batch's last step */
  min?: string;
  /** An inline message under the picker (out of range); the field is marked invalid while it shows */
  error?: string | null;
}) {
  const [isOpen, setIsOpen] = useState(false);

  // Changing only the time of day to one later than now means its most recent past occurrence (yesterday).
  function onPick(next: string) {
    const nowLocal = toLocalInputValue(new Date(Date.now() + FUTURE_SKEW_MS), timeZone);
    onChange(resolveLoggedAtInput(value, next, nowLocal));
  }

  return (
    <div className="space-y-2">
      <input type="hidden" data-log-time value={value} readOnly />
      <div className="flex items-center gap-2">
        <span className="text-xs font-bold text-muted">{label}</span>
        <button type="button" aria-expanded={isOpen} onClick={() => setIsOpen((v) => !v)}
          className={`${CHIP} border-edge bg-ground text-ink`}>
          <Icon name="clock" size={16} />{isEdit ? value.slice(11) : "Now"}
        </button>
      </div>
      {isOpen && (
        <input type="datetime-local" aria-label={label} required value={value} min={min} max={toLocalInputValue(new Date(), timeZone)}
          aria-invalid={Boolean(error)} onChange={(e) => onPick(e.target.value)} className={inputCls} />
      )}
      {error && <p role="alert" className="text-xs font-bold text-alert">{error}</p>}
    </div>
  );
}

export function NoteField({ value, onChange, placeholder }: { value: string; onChange: (next: string) => void; placeholder: string }) {
  return (
    <Field label="Note (optional)">
      <input value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} placeholder={placeholder} />
    </Field>
  );
}

/** The one "Changed diaper" chip, default off. */
export function DiaperChangedChip({ isOn, onToggle }: { isOn: boolean; onToggle: () => void }) {
  return (
    <button type="button" aria-pressed={isOn} onClick={onToggle}
      className={`${CHIP} ${isOn ? "border-berry bg-blush text-berry-ink" : "border-edge bg-white text-muted"}`}>
      <Icon name="diaper" size={16} />Changed diaper
    </button>
  );
}

/**
 * Photos are only held in memory here; they upload when Save is pressed, so cancelling leaves nothing in storage.
 * With `limit`, the photos already on the entry count too: a counter ("3 / 10") shows, Add stops at the limit, and a
 * selection that would go over keeps the first files that fit and says how many were skipped.
 */
export function DeferredPhotos({ files, onChange, limit }: { files: File[]; onChange: (next: File[]) => void; limit?: { otherCount: number } }) {
  const [message, setMessage] = useState("");
  const total = (limit?.otherCount ?? 0) + files.length;
  const isFull = limit ? !canAddPhoto(total) : false;

  function onPick(selected: File[]) {
    if (!limit) { onChange([...files, ...selected]); return; }
    const plan = planSelection(total, selected.length);
    setMessage(plan.message ?? "");
    onChange([...files, ...selected.slice(0, plan.accepted)]);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3">
        <label className={`inline-flex min-h-11 items-center gap-2 rounded-full border-2 border-dashed px-4 text-sm font-bold ${
          isFull ? "cursor-not-allowed border-edge bg-ground text-muted" : "cursor-pointer border-[#f0a6ba] bg-blush text-berry-ink"}`}>
          <Icon name="photo" size={20} />Add photos
          <input type="file" multiple accept="image/*" className="hidden" disabled={isFull}
            onChange={(e) => { onPick(Array.from(e.target.files ?? [])); e.target.value = ""; }} />
        </label>
        {limit && <span aria-live="polite" className={`text-[13px] font-bold ${isFull ? "text-berry-ink" : "text-muted"}`}>{photoCounterText(total)}</span>}
      </div>
      {message && <p role="status" className="text-[13px] font-bold text-berry-ink">{message}</p>}
      {files.length > 0 && (
        <ul className="space-y-1.5">
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-2xl border-2 border-edge bg-white py-1 pl-3 pr-1 text-xs font-semibold text-muted">
              <span className="min-w-0 truncate">{f.name}</span>
              <button type="button" onClick={() => { setMessage(""); onChange(files.filter((_, j) => j !== i)); }} aria-label={`Remove ${f.name}`}
                className="inline-flex size-11 flex-none items-center justify-center rounded-full text-muted hover:bg-ground">
                <Icon name="x" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
