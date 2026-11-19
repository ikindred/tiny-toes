"use client";
import { useContext } from "react";
import { Icon, type IconName } from "./icons";
import { FormPendingContext } from "./pending";

/** Big one-tap submit button; disabled while the log is being saved so a double-tap can't duplicate it. */
export default function QuickLogButton({ label, icon, toneCls }: { label: string; icon: IconName; toneCls: string }) {
  const pending = useContext(FormPendingContext);
  return (
    <button disabled={pending}
      className={`flex min-h-24 w-full flex-col items-center justify-center gap-1.5 rounded-[26px] border-2 border-edge text-sm font-extrabold shadow-[0_4px_0_var(--color-lift)] active:translate-y-px active:shadow-none disabled:opacity-60 ${toneCls}`}>
      <Icon name={icon} size={30} />
      {pending ? "Logging…" : label}
    </button>
  );
}
