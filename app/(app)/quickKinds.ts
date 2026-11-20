import type { IconName } from "@/components/icons";
import { DIAPER_CHANGE_KIND } from "@/lib/diaper";

export interface QuickKindMeta { kind: string; label: string; icon: IconName; tone: string }

/** One-tap kinds (they log immediately and also feed "Last logged"). */
export const QUICK_KINDS: QuickKindMeta[] = [
  { kind: "pee", label: "Pee", icon: "drop", tone: "bg-sky text-[#1f5e8c]" },
  { kind: "poop", label: "Poop", icon: "poop", tone: "bg-butter text-[#6b4a00]" },
  { kind: "feed", label: "Feed", icon: "bottle", tone: "bg-mint text-teal" },
];

/** A dry change: logs in one tap like the others, but it is not a pee or a poop. */
export const DIAPER_CHANGE_META: QuickKindMeta = { kind: DIAPER_CHANGE_KIND, label: "Diaper change", icon: "diaper", tone: "bg-blush text-berry-ink" };

/** The one-tap buttons in display order: pee, poop, the dry diaper change, then feed. */
export const ONE_TAP_BUTTONS: QuickKindMeta[] = [
  ...QUICK_KINDS.filter((k) => k.kind !== "feed"), DIAPER_CHANGE_META, ...QUICK_KINDS.filter((k) => k.kind === "feed"),
];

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
}
