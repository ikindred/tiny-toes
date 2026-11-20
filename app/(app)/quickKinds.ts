import type { IconName } from "@/components/icons";
import type { TraceEvent } from "@/lib/milk-rows";
import type { Correction } from "@/lib/milk-edit";
import { DIAPER_CHANGE_KIND } from "@/lib/diaper";

export interface QuickKindMeta { kind: string; label: string; icon: IconName; tone: string }

/** Display metadata for pee, poop and feed rows. */
export const QUICK_KINDS: QuickKindMeta[] = [
  { kind: "pee", label: "Pee", icon: "drop", tone: "bg-sky text-[#1f5e8c]" },
  { kind: "poop", label: "Poop", icon: "poop", tone: "bg-butter text-[#6b4a00]" },
  { kind: "feed", label: "Feed", icon: "bottle", tone: "bg-mint text-teal" },
];

/** Legacy standalone dry change: existing rows still render and edit, but it can no longer be created. */
export const DIAPER_CHANGE_META: QuickKindMeta = { kind: DIAPER_CHANGE_KIND, label: "Diaper change", icon: "diaper", tone: "bg-blush text-berry-ink" };

/** Milk opens its own sheet instead of logging in one tap, and has no "Last logged" row. */
export const MILK_KIND: QuickKindMeta = { kind: "milk", label: "Milk", icon: "milk", tone: "bg-lav text-[#5b3fa6]" };

/** Display metadata for every kind, keyed by kind. */
export const KIND_META: Record<string, QuickKindMeta> = Object.fromEntries(
  [...QUICK_KINDS, DIAPER_CHANGE_META, MILK_KIND].map((meta) => [meta.kind, meta]),
);

/** A quick_logs row as the list needs it (milk rows carry extra columns, see MilkLog). */
export interface QuickLogRecord {
  id: string;
  kind: string;
  logged_at: string;
  note: string | null;
  photo_paths: string[];
  /** Tagged "changed diaper" (pee and poop rows only) */
  diaper_changed?: boolean | null;
  /** Feed rows only: the milk the feed used, e.g. "Breast milk, leftover" (null when none) */
  milk_link_summary?: string | null;
  /** Milk rows only: the batch's trace, embedded by the page query */
  milk_events?: TraceEvent[] | null;
  /** Milk rows only: batch-level corrections (type, amount, unit, note) and step time corrections */
  milk_corrections?: Correction[] | null;
  milk_amount?: number | null;
  milk_unit?: string | null;
}
