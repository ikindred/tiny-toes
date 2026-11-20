"use client";
import { useState } from "react";
import { Icon, type IconName } from "./icons";
import LogDialog from "./LogDialog";
import { useNow } from "./useNow";
import { toLocalInputValue } from "@/lib/milk";
import { TILE_KINDS, shortAgo, tileSubtitle, type DialogKind } from "@/lib/quick-log-form";
import type { LogNowData } from "@/app/(app)/quickLast";

const TILE_META: Record<DialogKind, { label: string; icon: IconName; tone: string; span: string }> = {
  pee: { label: "Pee", icon: "drop", tone: "bg-sky text-[#1f5e8c]", span: "col-span-2" },
  poop: { label: "Poop", icon: "poop", tone: "bg-butter text-[#6b4a00]", span: "col-span-2" },
  sleep: { label: "Sleep", icon: "moon", tone: "bg-lav text-[#5b3fa6]", span: "col-span-2" },
  feed: { label: "Feed", icon: "bottle", tone: "bg-mint text-teal", span: "col-span-3" },
  milk: { label: "Milk", icon: "milk", tone: "bg-lav text-[#5b3fa6]", span: "col-span-3" },
};

/**
 * The Log now tiles: Pee, Poop and Sleep on the first row and Feed and Milk on the second on phones (a 6-column grid, so
 * 2+2+2 then 3+3), one row of five from md up. Each shows its icon, label and time since the last one.
 */
export default function LogNow({ babyId, timeZone, data }: { babyId: string; timeZone: string; data: LogNowData }) {
  const now = useNow();
  // "Now" is read in the click handler, never during render.
  const [open, setOpen] = useState<{ kind: DialogKind; initialTime: string } | null>(null);

  return (
    <>
      <div className="grid grid-cols-6 gap-2.5 md:grid-cols-5 md:gap-3">
        {TILE_KINDS.map((kind) => {
          const tile = TILE_META[kind];
          const isSleep = kind === "sleep";
          const subtitle = tileSubtitle(
            isSleep ? { lastAt: data.lastWake, sleepingSince: data.openSleep?.started_at } : { lastAt: data.last[kind] ?? null }, now,
          );
          return (
            <button key={kind} type="button" aria-haspopup="dialog"
              onClick={() => setOpen({ kind, initialTime: toLocalInputValue(new Date(), timeZone) })}
              className={`flex min-h-24 min-w-0 flex-col items-center justify-center gap-1 md:col-span-1 ${tile.span} rounded-[22px] border-2 border-edge px-1.5 py-2 text-center shadow-[0_4px_0_var(--color-lift)] active:translate-y-px active:shadow-none ${tile.tone}`}>
              <Icon name={tile.icon} size={26} />
              <span className="text-[13px] font-extrabold leading-tight">{isSleep && data.openSleep ? "Wake up" : tile.label}</span>
              <span className="min-h-4 text-[11px] font-bold leading-tight opacity-80">{subtitle}</span>
            </button>
          );
        })}
      </div>
      {/* Derived from the same diaper-change definition as the analytics (tagged pee and poop, plus legacy standalone rows). */}
      <p className="text-[13px] font-bold text-muted">
        Last diaper change: {data.last.diaper_change ? (now === null ? "…" : shortAgo(new Date(data.last.diaper_change).getTime(), now)) : "none yet"}
      </p>
      {open && (
        <LogDialog mode="create" kind={open.kind} initialTime={open.initialTime} openSleep={open.kind === "sleep" ? data.openSleep : null}
          babyId={babyId} timeZone={timeZone} onClose={() => setOpen(null)} />
      )}
    </>
  );
}
