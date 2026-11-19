"use client";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Icon } from "./icons";
import { Field, btnCls, ghostBtn, inputCls } from "./ui";
import PhotoPicker from "./PhotoPicker";
import ExistingPhotos from "./ExistingPhotos";
import { addMilkLog, updateMilkLog } from "@/app/(app)/actions";
import {
  MILK_LOCATIONS, MILK_STATES, MILK_TYPES, clockLabel, milkLocationLabel, milkStateLabel, milkTypeLabel, toLocalInputValue,
  type MilkFormInitial, type MilkLocation, type MilkState, type MilkType,
} from "@/lib/milk";

const GUIDANCE_NOTE = "Based on CDC guidance for healthy full-term babies. Check with your pediatrician.";
const SAVE_FAILURE = "Couldn't save. Check your connection and try again.";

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
        <MilkDialog babyId={babyId} initial={initial} initialTime={openWithTime} onClose={() => setOpenWithTime(null)} />
      )}
    </>
  );
}

function MilkDialog({ babyId, initial, initialTime, onClose }: {
  babyId: string; initial?: MilkFormInitial; initialTime: string; onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [type, setType] = useState<MilkType>(initial?.type ?? "breast");
  const [state, setState] = useState<MilkState>(initial?.state ?? "fresh");
  const [location, setLocation] = useState<MilkLocation>(initial?.location ?? "room");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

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
    setIsSaving(true);
    setError("");
    try {
      const result = initial ? await updateMilkLog(formData) : await addMilkLog(formData);
      if ("error" in result) {
        setError(result.error);
        setIsSaving(false);
        return;
      }
      onClose();
    } catch {
      setError(SAVE_FAILURE);
      setIsSaving(false);
    }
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
          <h2 id={titleId} className="font-display text-xl font-semibold text-ink">{initial ? "Edit milk note" : "Milk note"}</h2>
        </div>
        {initial && <input type="hidden" name="id" value={initial.id} />}

        <Choice legend="Milk" name="milk_type" options={MILK_TYPES} value={type} onChange={setType} labelOf={milkTypeLabel} />
        <Choice legend="State" name="milk_state" options={MILK_STATES} value={state} onChange={setState} labelOf={milkStateLabel} />
        {state === "fresh" && (
          <Choice legend="Kept in" name="milk_location" options={MILK_LOCATIONS} value={location} onChange={setLocation} labelOf={milkLocationLabel} />
        )}
        {type === "formula" && state === "leftover" && (
          <p className="rounded-2xl bg-butter px-3.5 py-2.5 text-[13px] font-bold text-[#6b4a00]">Discard, do not refrigerate.</p>
        )}

        <Field label={clockLabel(type, state)}>
          <input type="datetime-local" name="logged_at" required defaultValue={initialTime} className={inputCls} />
        </Field>
        <Field label="Note (optional)">
          <input name="note" defaultValue={initial?.note ?? ""} className={inputCls} placeholder="120 mL, left side…" />
        </Field>
        {initial && <ExistingPhotos photos={initial.photos} name="removed" />}
        <PhotoPicker babyId={babyId} name="photos" />

        {error && <p role="alert" className="text-sm font-bold text-alert">{error}</p>}
        <div className="flex gap-2">
          <button className={btnCls} disabled={isSaving}>{isSaving ? "Saving…" : "Save"}</button>
          <button type="button" onClick={cancel} disabled={isSaving} className={`${ghostBtn} disabled:opacity-50`}>Cancel</button>
        </div>
        <p className="text-xs font-semibold text-muted">{GUIDANCE_NOTE}</p>
      </form>
    </dialog>
  );
}

function Choice<T extends string>({ legend, name, options, value, onChange, labelOf }: {
  legend: string; name: string; options: readonly T[]; value: T; onChange: (next: T) => void; labelOf: (option: T) => string;
}) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs font-bold text-muted">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option} className="relative">
            <input type="radio" name={name} value={option} checked={value === option} onChange={() => onChange(option)} className="peer sr-only" />
            <span className="inline-flex min-h-11 cursor-pointer items-center rounded-full border-2 border-edge bg-white px-4 text-[13px] font-bold text-ink peer-checked:border-berry peer-checked:bg-berry peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-berry">
              {labelOf(option)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
