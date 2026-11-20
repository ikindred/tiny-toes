"use client";
import { useState, type FormEvent, type ReactNode } from "react";
import LogSheet from "./LogSheet";
import InlineDelete from "./InlineDelete";
import ExistingPhotos, { type ExistingPhoto } from "./ExistingPhotos";
import { DeferredPhotos } from "./LogFields";
import { Icon } from "./icons";
import { Field, inputCls } from "./ui";
import { useGuardedAction } from "./pending";
import { addMeasurement, deleteRow, updateMeasurement } from "@/app/(app)/actions";
import { DELETE_MEASUREMENT_QUESTION } from "@/lib/delete-flow";
import { MEASURES, MEASURE_ORDER, parseMeasurementForm } from "@/lib/growth";
import { createUploadSession } from "@/lib/quick-log-form";
import { removePhotos, uploadPhoto } from "@/lib/upload-photo";

export interface MeasurementValues { id: string; measured_on: string; weight_kg: string; height_cm: string; head_cm: string; note: string }

const PRIMARY = "inline-flex min-h-11 items-center gap-1.5 rounded-full bg-berry px-4 text-[13px] font-extrabold text-white shadow-[0_3px_0_#8f1f4c] active:translate-y-px active:shadow-none";

/** The compact primary button in the Growth header; opens the add dialog. */
export function AddMeasurementButton({ babyId, today }: { babyId: string; today: string }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} aria-haspopup="dialog" className={PRIMARY}>
        <Icon name="plus" size={18} />Add<span className="hidden sm:inline">&nbsp;measurement</span>
      </button>
      {isOpen && (
        <MeasurementDialog babyId={babyId} photos={[]} onClose={() => setIsOpen(false)}
          initial={{ id: "", measured_on: today, weight_kg: "", height_cm: "", head_cm: "", note: "" }} today={today} />
      )}
    </>
  );
}

/** A history row as one button that opens its details sheet (edit; Delete inside behind a confirm step). */
export function MeasurementRowButton({ values, photos, babyId, today, ariaLabel, className, children }: {
  values: MeasurementValues; photos: ExistingPhoto[]; babyId: string; today: string; ariaLabel: string; className?: string; children: ReactNode;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setIsOpen(true)} aria-haspopup="dialog" aria-label={ariaLabel} className={`min-h-11 text-left ${className ?? ""}`}>
        {children}
      </button>
      {isOpen && <MeasurementDialog babyId={babyId} initial={values} photos={photos} today={today} onClose={() => setIsOpen(false)} />}
    </>
  );
}

function MeasurementDialog({ babyId, initial, photos, today, onClose }: {
  babyId: string; initial: MeasurementValues; photos: ExistingPhoto[]; today: string; onClose: () => void;
}) {
  const isEdit = initial.id !== "";
  const { run, isPending, error } = useGuardedAction();
  const [values, setValues] = useState(initial);
  const [files, setFiles] = useState<File[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  // Photos are held in memory and uploaded on Save, so cancelling leaves no file behind.
  const [session] = useState(() => createUploadSession((file) => uploadPhoto(babyId, file), removePhotos));
  const set = (patch: Partial<MeasurementValues>) => setValues((v) => ({ ...v, ...patch }));

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    try {
      parseMeasurementForm((name) => (values as unknown as Record<string, string>)[name] ?? null, today); // friendly message before any upload
    } catch (problem) {
      setMessage(problem instanceof Error ? problem.message : "Check the numbers and try again.");
      return;
    }
    const isOk = await run(async () => {
      const paths = await session.uploadAll(files);
      const formData = new FormData();
      for (const [key, value] of Object.entries(values)) formData.set(key, value);
      formData.set("photos", JSON.stringify(paths));
      formData.set("removed", JSON.stringify(removed));
      return isEdit ? updateMeasurement(formData) : addMeasurement(formData);
    });
    if (!isOk) return;
    await session.confirmSaved().catch(() => undefined);
    onClose();
  }

  async function cancel() {
    await session.discard().catch(() => undefined);
    onClose();
  }

  return (
    <LogSheet title={isEdit ? "Edit measurement" : "Add measurement"} icon={<Icon name="ruler" size={22} />} onClose={() => void cancel()}
      onSubmit={onSubmit} isSaving={isPending} error={message || error}
      footerExtra={isEdit ? <InlineDelete action={deleteRow} data={{ table: "measurements", id: initial.id }} question={DELETE_MEASUREMENT_QUESTION} onDeleted={onClose} /> : undefined}>
      <Field label="Date"><input type="date" required max={today} value={values.measured_on} onChange={(e) => set({ measured_on: e.target.value })} className={`${inputCls} min-w-0`} /></Field>
      <div className="grid grid-cols-2 gap-3">
        {MEASURE_ORDER.map((key) => {
          const meta = MEASURES[key];
          return (
            <Field key={key} label={`${meta.label} (${meta.unit})`}>
              <input type="text" inputMode="decimal" value={values[meta.field]} onChange={(e) => set({ [meta.field]: e.target.value })}
                className={`${inputCls} min-w-0`} placeholder={key === "weight" ? "4.25" : "55"} />
            </Field>
          );
        })}
      </div>
      <p className="-mt-2 text-xs font-semibold text-muted">Each one is optional, but enter at least one.</p>
      <Field label="Note"><input value={values.note} onChange={(e) => set({ note: e.target.value })} className={inputCls} placeholder="Pediatrician visit, home scale…" /></Field>
      {isEdit && <ExistingPhotos photos={photos} name="removed_unused" onChange={setRemoved} />}
      <DeferredPhotos files={files} onChange={setFiles} />
    </LogSheet>
  );
}
