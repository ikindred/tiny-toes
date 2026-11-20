"use client";
import { useState } from "react";
import { Icon } from "./icons";
import { Field, chipCls, inputCls } from "./ui";
import {
  END_CHOICES, END_LABEL, FREQUENCIES, FREQUENCY_LABEL, MAX_TIMES, MIN_TIMES, addTime, endChoiceOf, endDateFor, frequencyOf,
  removeTime, switchFrequency, validateTimes, type EndChoice, type Frequency,
} from "@/lib/med-schedule";

const chip = (on: boolean) => `${chipCls(on)} min-w-0`;

/**
 * The schedule part of the medication form: how often (chips), one time field per dose, Start, End (chips) and the
 * email switch. It submits `times` (comma-separated, sorted by the server), `start_date`, `end_date` and
 * `email_reminder` through hidden inputs, so the server action stays a plain FormData reader.
 */
export default function MedicationScheduleFields({ initialTimes, initialStart, initialEnd, initialEmail, needsTime = false }: {
  initialTimes: string[]; initialStart: string; initialEnd: string | null; initialEmail: boolean; needsTime?: boolean;
}) {
  const [times, setTimes] = useState<string[]>(initialTimes);
  const [frequency, setFrequency] = useState<Frequency>(frequencyOf(initialTimes));
  const [start, setStart] = useState(initialStart);
  const [endChoice, setEndChoice] = useState<EndChoice>(endChoiceOf(initialStart, initialEnd));
  const [customEnd, setCustomEnd] = useState(initialEnd ?? "");
  const [isEmailOn, setIsEmailOn] = useState(initialEmail);

  const { errors } = validateTimes(times);
  const isCustom = frequency === "custom";
  const end = endDateFor(endChoice, start, customEnd);

  function chooseFrequency(next: Frequency) {
    setFrequency(next);
    setTimes((current) => switchFrequency(current, next));
  }
  const setTime = (index: number, value: string) => setTimes((current) => current.map((t, i) => (i === index ? value : t)));

  return (
    <div className="space-y-4">
      <input type="hidden" name="times" value={times.join(",")} />
      <input type="hidden" name="end_date" value={end ?? ""} />
      <input type="hidden" name="email_reminder" value={isEmailOn ? "1" : "0"} />

      <fieldset className="space-y-2">
        <legend className="text-xs font-bold text-muted">How often</legend>
        <div className="flex flex-wrap gap-2">
          {FREQUENCIES.map((f) => (
            <button key={f} type="button" aria-pressed={frequency === f} onClick={() => chooseFrequency(f)} className={chip(frequency === f)}>
              {FREQUENCY_LABEL[f]}
            </button>
          ))}
        </div>
      </fieldset>

      {needsTime && (
        <p role="note" className="flex gap-2 rounded-2xl bg-butter px-3.5 py-2.5 text-[13px] font-bold text-[#6b4a00]">
          <Icon name="info" size={18} className="mt-0.5 flex-none" />
          This medication has no readable time yet. Set a time below and save to start reminders.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3">
        {times.map((time, index) => (
          <div key={index} className="min-w-0 space-y-1">
            <Field label={`Time ${index + 1}`}>
              <input type="time" step={60} required value={time} onChange={(e) => setTime(index, e.target.value)}
                aria-invalid={errors[index] !== null} className={`${inputCls} min-w-0`} />
            </Field>
            {errors[index] && <p role="alert" className="text-xs font-bold text-alert">{errors[index]}</p>}
            {isCustom && times.length > MIN_TIMES && (
              <button type="button" onClick={() => setTimes((c) => removeTime(c, index))}
                className="inline-flex min-h-11 items-center gap-1 text-[13px] font-bold text-muted underline">
                <Icon name="x" size={14} />Remove time
              </button>
            )}
          </div>
        ))}
      </div>
      {isCustom && times.length < MAX_TIMES && (
        <button type="button" onClick={() => setTimes((c) => addTime(c))}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 border-edge bg-ground px-4 text-[13px] font-bold text-muted">
          <Icon name="plus" size={16} />Add time
        </button>
      )}
      <p className="text-[13px] font-bold text-muted">Repeats: Daily</p>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Start"><input type="date" name="start_date" required value={start} onChange={(e) => setStart(e.target.value)} className={`${inputCls} min-w-0`} /></Field>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-xs font-bold text-muted">End (optional)</legend>
        <div className="flex flex-wrap gap-2">
          {END_CHOICES.map((c) => (
            <button key={c} type="button" aria-pressed={endChoice === c} onClick={() => setEndChoice(c)} className={chip(endChoice === c)}>
              {END_LABEL[c]}
            </button>
          ))}
        </div>
        {endChoice === "custom" && (
          <input type="date" aria-label="End date" min={start} value={customEnd} onChange={(e) => setCustomEnd(e.target.value)} className={inputCls} />
        )}
        {end && endChoice !== "custom" && <p className="text-xs font-semibold text-muted">Last dose day: {end}</p>}
      </fieldset>

      <button type="button" aria-pressed={isEmailOn} onClick={() => setIsEmailOn((v) => !v)}
        className={`${chip(isEmailOn)} gap-1.5`}>
        <Icon name="bell" size={16} />Email me a reminder
      </button>
    </div>
  );
}
