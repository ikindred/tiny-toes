"use client";
import { MILK_LOCATIONS, MILK_TYPES, FREEZER_HELPER_TEXT, MILK_GUIDANCE_NOTE, milkLocationLabel, milkTypeLabel, type MilkLocation, type MilkType } from "@/lib/milk";

const FORMULA_NOT_FROZEN_HINT = "Prepared formula should not be frozen.";

/** The create-batch part of the milk dialog: type and where it is kept. Time, note and photos are the shared fields. */
export default function MilkFields({ type, location, onTypeChange, onLocationChange }: {
  type: MilkType; location: MilkLocation; onTypeChange: (next: MilkType) => void; onLocationChange: (next: MilkLocation) => void;
}) {
  const isFormula = type === "formula";
  return (
    <>
      <Choice legend="Milk" name="milk_type" options={MILK_TYPES} value={type} onChange={onTypeChange} labelOf={milkTypeLabel} />
      <Choice legend="Kept in" name="milk_location" options={MILK_LOCATIONS} value={location} onChange={onLocationChange}
        labelOf={milkLocationLabel} disabled={isFormula ? ["freezer"] : []} />
      {isFormula && <p className="text-xs font-semibold text-muted">Freezer is off for formula. {FORMULA_NOT_FROZEN_HINT}</p>}
      {!isFormula && location === "freezer" && <p className="text-xs font-semibold text-muted">{FREEZER_HELPER_TEXT}</p>}
      <p className="text-xs font-semibold text-muted">Move it, freeze it, warm it or finish it later from Milk watch.</p>
      <p className="text-xs font-semibold text-muted">{MILK_GUIDANCE_NOTE}</p>
    </>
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
