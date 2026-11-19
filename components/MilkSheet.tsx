"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Icon } from "./icons";
import { Field, btnCls, ghostBtn, inputCls } from "./ui";
import PhotoPicker from "./PhotoPicker";
import ExistingPhotos from "./ExistingPhotos";
import { addMilkLog, updateMilkLog } from "@/app/(app)/actions";
import MilkHelpSheet from "./MilkHelpSheet";
import { useGuardedAction, usePending } from "./pending";
import { FUTURE_SKEW_MS, resolveLoggedAtInput } from "@/lib/milk-time";
import {
  FREEZER_HELPER_TEXT, MILK_GUIDANCE_NOTE, MILK_LOCATIONS, MILK_STATES, MILK_THAW_METHODS, MILK_TYPES, clockLabel,
  isSaveBlocked, milkLocationLabel, milkStateLabel, milkThawLabel, milkTypeLabel, milkWarnings, toLocalInputValue,
  type MilkFormInitial, type MilkLocation, type MilkSelection, type MilkState, type MilkThawMethod, type MilkType,
} from "@/lib/milk";

const FORMULA_NOT_FROZEN_HINT = "Prepared formula should not be frozen.";

/** Opens the milk sheet: a big "Milk" tile to add a note, or a small Edit button for an existing one. */
export default function MilkSheet({ babyId, tz, initial, variant }: {
  babyId: string; tz: string; initial?: MilkFormInitial; variant: "tile" | "ghost";
}) {
  const [openWithTime, setOpenWithTime] = useState<string | null>(null);

  // "Now" is read in the click handler, never during render.
  const open = () => setOpenWithTime(initial?.time ?? toLocalInputValue(new Date(), tz));

  return (
    <>
      {variant === "tile" ? (
        <button type="button" onClick={open}
          className="flex min-h-24 w-full flex-col items-center justify-center gap-1.5 rounded-[26px] border-2 border-edge bg-lav text-sm font-extrabold text-[#5b3fa6] shadow-[0_4px_0_var(--color-lift)] active:translate-y-px active:shadow-none">
          <Icon name="milk" size={30} />
          Milk
        </button>
      ) : (
        <button type="button" onClick={open} className={ghostBtn}>Edit</button>
      )}
      {openWithTime !== null && (
        <MilkDialog babyId={babyId} tz={tz} initial={initial} initialTime={openWithTime} onClose={() => setOpenWithTime(null)} />
      )}
    </>
  );
}

function MilkDialog({ babyId, tz, initial, initialTime, onClose }: {
  babyId: string; tz: string; initial?: MilkFormInitial; initialTime: string; onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [type, setType] = useState<MilkType>(initial?.type ?? "breast");
  const [state, setState] = useState<MilkState>(initial?.state ?? "fresh");
  const [location, setLocation] = useState<MilkLocation>(initial?.location ?? "room");
  const [thawMethod, setThawMethod] = useState<MilkThawMethod>(initial?.thawMethod ?? "fridge");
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
  const selection: MilkSelection = {
    type, state, location: state === "fresh" ? location : null, thawMethod: state === "thawed" ? thawMethod : null,
  };
  const warnings = milkWarnings(selection);
  const isBlocked = isSaveBlocked(selection);

  // Formula can never be frozen or thawed, so switching to formula steps those choices back.
  function onTypeChange(next: MilkType) {
    setType(next);
    if (next === "formula") {
      if (state === "thawed") setState("fresh");
      if (location === "freezer") setLocation("room");
    }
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
    const isOk = await run(() => (initial ? updateMilkLog(formData) : addMilkLog(formData)));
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
          <h2 id={titleId} className="min-w-0 flex-1 font-display text-xl font-semibold text-ink">{initial ? "Edit milk note" : "Milk note"}</h2>
          <MilkHelpSheet />
        </div>
        {initial && <input type="hidden" name="id" value={initial.id} />}

        <Choice legend="Milk" name="milk_type" options={MILK_TYPES} value={type} onChange={onTypeChange} labelOf={milkTypeLabel} />
        <Choice legend="State" name="milk_state" options={MILK_STATES} value={state} onChange={setState} labelOf={milkStateLabel}
          disabled={isFormula ? ["thawed"] : []} />
        {isFormula && <p className="text-xs font-semibold text-muted">Thawed isn&apos;t available for formula. {FORMULA_NOT_FROZEN_HINT}</p>}
        {state === "fresh" && (
          <>
            <Choice legend="Kept in" name="milk_location" options={MILK_LOCATIONS} value={location} onChange={setLocation} labelOf={milkLocationLabel}
              disabled={isFormula ? ["freezer"] : []} />
            {isFormula && <p className="text-xs font-semibold text-muted">Freezer is off for formula. {FORMULA_NOT_FROZEN_HINT}</p>}
            {!isFormula && location === "freezer" && <p className="text-xs font-semibold text-muted">{FREEZER_HELPER_TEXT}</p>}
          </>
        )}
        {state === "thawed" && (
          <Choice legend="Thawed" name="milk_thaw_method" options={MILK_THAW_METHODS} value={thawMethod} onChange={setThawMethod} labelOf={milkThawLabel} />
        )}

        <Field label={clockLabel(type, state, selection.location, selection.thawMethod)}>
          <input type="datetime-local" name="logged_at" required value={loggedAt} onChange={(e) => onLoggedAtChange(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Note (optional)">
          <input name="note" defaultValue={initial?.note ?? ""} className={inputCls} placeholder="120 mL, left side…" />
        </Field>
        {initial && <ExistingPhotos photos={initial.photos} name="removed" />}
        <PhotoPicker babyId={babyId} name="photos" />

        {warnings.length > 0 && (
          <div className="space-y-2">
            {warnings.map((w) => (
              <p key={w.id} role="note" className={`flex gap-2.5 rounded-2xl px-3.5 py-2.5 text-[13px] font-bold leading-relaxed ${
                w.severity === "firm" ? "border-2 border-berry bg-white text-berry-ink" : "bg-butter text-[#6b4a00]"}`}>
                <Icon name={w.severity === "firm" ? "alert" : "info"} size={18} className="mt-0.5 flex-none" />
                <span><span className="font-extrabold">{w.severity === "firm" ? "Important: " : "Not recommended: "}</span>{w.message}</span>
              </p>
            ))}
          </div>
        )}
        {error && <p role="alert" className="text-sm font-bold text-alert">{error}</p>}
        <div className="flex gap-2">
          <button className={`${btnCls} disabled:opacity-50`} disabled={isSaving || isBlocked || isUploading}>{isSaving ? "Saving…" : isUploading ? "Uploading…" : "Save"}</button>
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
