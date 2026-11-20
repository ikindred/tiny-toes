"use client";
import { Icon } from "./icons";
import { useGuardedAction } from "./pending";
import { setDiaperChanged } from "@/app/(app)/actions";

/** One-tap "Changed diaper" tag on a pee or poop row. Off by default; a second tap removes it. */
export default function DiaperChip({ id, isOn }: { id: string; isOn: boolean }) {
  const { run, isPending, error } = useGuardedAction();

  async function toggle() {
    const formData = new FormData();
    formData.set("id", id);
    formData.set("value", String(!isOn));
    await run(() => setDiaperChanged(formData));
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" onClick={() => void toggle()} aria-pressed={isOn} disabled={isPending}
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border-2 px-4 text-[13px] font-bold disabled:opacity-60 ${
          isOn ? "border-berry bg-blush text-berry-ink" : "border-edge bg-white text-muted hover:bg-ground"}`}>
        <Icon name="diaper" size={16} />
        Changed diaper
      </button>
      {error && <p role="alert" className="text-xs font-bold text-alert">{error}</p>}
    </div>
  );
}
