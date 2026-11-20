"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Icon } from "./icons";
import { Field, btnCls, ghostBtn, inputCls } from "./ui";
import PhotoPicker from "./PhotoPicker";
import { addMilkLog } from "@/app/(app)/actions";
import MilkHelpSheet from "./MilkHelpSheet";
import { useGuardedAction, usePending } from "./pending";
import { FUTURE_SKEW_MS, resolveLoggedAtInput } from "@/lib/milk-time";
import {
  FREEZER_HELPER_TEXT, MILK_GUIDANCE_NOTE, MILK_LOCATIONS, MILK_TYPES, clockLabel, milkLocationLabel, milkTypeLabel,
  toLocalInputValue, type MilkLocation, type MilkType,
} from "@/lib/milk";

const FORMULA_NOT_FROZEN_HINT = "Prepared formula should not be frozen.";

/** The big "Milk" tile on Today and Quick notes. It starts a new batch; every later step happens on Milk watch. */
export default function MilkSheet({ babyId, tz }: { babyId: string; tz: string }) {
  const [openWithTime, setOpenWithTime] = useState<string | null>(null);

  // "Now" is read in the click handler, never during render.
  const open = () => setOpenWithTime(toLocalInputValue(new Date(), tz));

  return (
    <>
      <button type="button" onClick={open}
        className="flex min-h-24 w-full flex-col items-center justify-center gap-1.5 rounded-[26px] border-2 border-edge bg-lav text-sm font-extrabold text-[#5b3fa6] shadow-[0_4px_0_var(--color-lift)] active:translate-y-px active:shadow-none">
        <Icon name="milk" size={30} />
        Milk
      </button>
      {openWithTime !== null && (
        <MilkDialog babyId={babyId} tz={tz} initialTime={openWithTime} onClose={() => setOpenWithTime(null)} />
      )}
    </>
  );
}

function MilkDialog({ babyId, tz, initialTime, onClose }: {
  babyId: string; tz: string; initialTime: string; onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [type, setType] = useState<MilkType>("breast");
  const [location, setLocation] = useState<MilkLocation>("room");
  const { run, isPending: isSaving, error } = useGuardedAction();
  const { isUploading } = usePending();
  const [loggedAt, setLoggedAt] = useState(initialTime);

  // Changing only the time of day to one later than now means its most recent past occurrence (yesterday).
  // The clock is read in the handler, never during render.
  function onLoggedAtChange(next: string) {
    const nowLocal = toLocalInputValue(new Date(Date.now() + FUTURE_SKEW_MS), tz);
    setLoggedAt((previous) => resolveLoggedAtInput(previous, next, nowLocal));
  }

  const isFormula = type === "formula";

  // Prepared formula is never frozen, so switching to formula steps that choice back.
  function onTypeChange(next: MilkType) {
    setType(next);
    if (next === "formula" && location === "freezer") setLocation("room");
  }

  // Native modal <dialog>: focus trap, Esc, inert background, focus returns to the trigger on close.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog.open) dialog.close();
    };
  }, []);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    const isOk = await run(() => addMilkLog(formData));
    if (isOk) onClose();
  }

  const cancel = () => { if (!isSaving) onClose(); };

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); cancel(); }}
      onClick={(e) => { if (e.target === e.currentTarget) cancel(); }}
      className="fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none bg-transparent p-0 backdrop:bg-[rgb(59_47_58/0.45)] md:inset-0 md:m-auto md:h-fit md:max-w-lg">
      <form onSubmit={onSubmit}
        className="max-h-[92dvh] space-y-4 overflow-y-auto rounded-t-[26px] border-2 border-edge bg-white px-5 pb-6 pt-5 shadow-[0_4px_0_var(--color-lift)] motion-safe:transition motion-safe:duration-200 starting:translate-y-6 starting:opacity-0 md:rounded-[26px]">
        <div className="flex items-center gap-3">
          <span className="flex size-11 flex-none items-center justify-center rounded-full bg-lav text-[#5b3fa6]">
            <Icon name="milk" size={22} />
          </span>
          <h2 id={titleId} className="min-w-0 flex-1 font-display text-xl font-semibold text-ink">New milk</h2>
          <MilkHelpSheet />
        </div>

        <Choice legend="Milk" name="milk_type" options={MILK_TYPES} value={type} onChange={onTypeChange} labelOf={milkTypeLabel} />
        <Field label={clockLabel(type, "fresh", "room")}>
          <input type="datetime-local" name="logged_at" required value={loggedAt} onChange={(e) => onLoggedAtChange(e.target.value)} className={inputCls} />
        </Field>
        <Choice legend="Kept in" name="milk_location" options={MILK_LOCATIONS} value={location} onChange={setLocation} labelOf={milkLocationLabel}
          disabled={isFormula ? ["freezer"] : []} />
        {isFormula && <p className="text-xs font-semibold text-muted">Freezer is off for formula. {FORMULA_NOT_FROZEN_HINT}</p>}
        {!isFormula && location === "freezer" && <p className="text-xs font-semibold text-muted">{FREEZER_HELPER_TEXT}</p>}
        <p className="text-xs font-semibold text-muted">Move it, freeze it, warm it or finish it later from Milk watch.</p>

        <Field label="Note (optional)">
          <input name="note" className={inputCls} placeholder="120 mL, left side…" />
        </Field>
        <PhotoPicker babyId={babyId} name="photos" />

        {error && <p role="alert" className="text-sm font-bold text-alert">{error}</p>}
        <div className="flex gap-2">
          <button className={`${btnCls} disabled:opacity-50`} disabled={isSaving || isUploading}>{isSaving ? "Saving…" : isUploading ? "Uploading…" : "Save"}</button>
          <button type="button" onClick={cancel} disabled={isSaving} className={`${ghostBtn} disabled:opacity-50`}>Cancel</button>
        </div>
        <p className="text-xs font-semibold text-muted">{MILK_GUIDANCE_NOTE}</p>
      </form>
    </dialog>
  );
}

function Choice<T extends string>({ legend, name, options, value, onChange, labelOf, disabled = [] }: {
  legend: string; name: string; options: readonly T[]; value: T; onChange: (next: T) => void; labelOf: (option: T) => string;
  disabled?: readonly T[];
}) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs font-bold text-muted">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option} className="relative">
            <input type="radio" name={name} value={option} checked={value === option} disabled={disabled.includes(option)}
              onChange={() => onChange(option)} className="peer sr-only" />
            <span className="inline-flex min-h-11 cursor-pointer items-center rounded-full border-2 border-edge bg-white px-4 text-[13px] font-bold text-ink peer-checked:border-berry peer-checked:bg-berry peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-berry peer-disabled:cursor-not-allowed peer-disabled:text-muted peer-disabled:line-through peer-disabled:opacity-50">
              {labelOf(option)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
