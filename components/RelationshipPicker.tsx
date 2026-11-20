"use client";
import { inputCls } from "./ui";
import { MAX_RELATIONSHIP_LABEL, RELATIONSHIPS, type Relationship } from "@/lib/relationship";

const chip = (on: boolean) =>
  `inline-flex min-h-11 items-center rounded-full border-2 px-4 text-[13px] font-bold ${on ? "border-berry bg-berry text-white" : "border-edge bg-white text-ink"}`;

/**
 * The relationship choice as chips, with a short label field for Other. Controlled, and it submits through hidden
 * inputs named `relationship` and `relationship_label`, so it works in a plain form as well as in a sheet.
 */
export default function RelationshipPicker({ legend, value, label, onChange }: {
  legend: string; value: Relationship; label: string; onChange: (next: { relationship: Relationship; label: string }) => void;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="mb-2 text-xs font-bold text-muted">{legend}</legend>
      <input type="hidden" name="relationship" value={value} />
      <input type="hidden" name="relationship_label" value={value === "Other" ? label : ""} />
      <div className="flex flex-wrap gap-2">
        {RELATIONSHIPS.map((r) => (
          <button key={r} type="button" aria-pressed={value === r} onClick={() => onChange({ relationship: r, label })} className={chip(value === r)}>
            {r}
          </button>
        ))}
      </div>
      {value === "Other" && (
        <input value={label} maxLength={MAX_RELATIONSHIP_LABEL} onChange={(e) => onChange({ relationship: value, label: e.target.value })}
          aria-label="Short label, for example Nanny" placeholder="e.g. Nanny, Aunt" className={inputCls} />
      )}
    </fieldset>
  );
}
