import type { ReactNode } from "react";
import { Icon, type IconName } from "./icons";

export const inputCls =
  "w-full rounded-2xl border-2 border-edge bg-white px-4 py-2.5 text-sm font-semibold text-ink outline-none placeholder:text-muted/70 focus:border-berry";
export const btnCls =
  "min-h-11 rounded-full bg-berry px-5 text-sm font-extrabold text-white shadow-[0_3px_0_#8f1f4c] active:translate-y-px active:shadow-none disabled:opacity-50";
export const ghostBtn =
  "inline-flex min-h-11 items-center rounded-full border-2 border-edge bg-ground px-4 text-[13px] font-bold text-muted hover:bg-white";
export const chipCls = (on: boolean) =>
  `inline-flex min-h-11 items-center rounded-full border-2 px-4 text-[13px] font-bold shadow-[0_3px_0_var(--color-lift)] ${
    on ? "border-berry bg-berry text-white shadow-[0_3px_0_#8f1f4c]" : "border-edge bg-white text-ink"
  }`;

export type Tone = "blush" | "mint" | "sky" | "butter" | "lav";
const TONES: Record<Tone, string> = {
  blush: "bg-blush text-berry-ink",
  mint: "bg-mint text-teal",
  sky: "bg-sky text-[#1f5e8c]",
  butter: "bg-butter text-[#6b4a00]",
  lav: "bg-lav text-[#5b3fa6]",
};

export function Card({
  title, children, right, icon = "home", tone = "blush",
}: { title: string; children: ReactNode; right?: ReactNode; icon?: IconName; tone?: Tone }) {
  return (
    <section className="space-y-3 rounded-[26px] border-2 border-edge bg-white px-4 pb-4 pt-3.5 shadow-[0_4px_0_var(--color-lift)]">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={`flex size-9 flex-none items-center justify-center rounded-full ${TONES[tone]}`}>
            <Icon name={icon} size={20} />
          </span>
          <h2 className="truncate font-display text-lg font-semibold text-ink">{title}</h2>
        </div>
        {right && <span className="flex-none text-[13px] font-bold text-berry-ink">{right}</span>}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-bold text-muted">{label}</span>
      {children}
    </label>
  );
}

/** Collapsible "add" form styled as a dashed pill button. */
export function Details({ summary, children }: { summary: string; children: ReactNode }) {
  return (
    <details className="group md:col-span-2">
      <summary className="flex min-h-13 cursor-pointer list-none items-center justify-center gap-2 rounded-full border-2 border-dashed border-[#f0a6ba] bg-blush px-5 text-[15px] font-extrabold text-berry-ink">
        <Icon name="plus" size={20} strokeWidth={2.6} />
        {summary}
      </summary>
      <div className="mt-3 rounded-[26px] border-2 border-edge bg-white p-4 shadow-[0_4px_0_var(--color-lift)]">{children}</div>
    </details>
  );
}

const TAGS = {
  milestone: { label: "Milestone", icon: "star", cls: "bg-mint text-teal", dot: "text-[#3faf8a]" },
  concern: { label: "Concern", icon: "dot", cls: "bg-butter text-[#6b4a00]", dot: "text-[#e9b93e]" },
  moment: { label: "Moment", icon: "heart", cls: "bg-blush text-berry-ink", dot: "text-[#f2799c]" },
} as const;
export type Kind = keyof typeof TAGS;
export const KINDS = TAGS;

export function Tag({ kind }: { kind: Kind }) {
  const t = TAGS[kind];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-2.5 pr-3 text-xs font-bold ${t.cls}`}>
      <Icon name={t.icon} size={13} filled strokeWidth={1} className={t.dot} />
      {t.label}
    </span>
  );
}

export function KindDot({ kind }: { kind: Kind }) {
  const t = TAGS[kind];
  return <Icon name={t.icon} size={16} filled strokeWidth={1} className={t.dot} />;
}

const TILT = ["-rotate-[2.5deg]", "rotate-2", "rotate-[1.5deg]", "-rotate-2"];
const TINT = ["bg-mint", "bg-lav", "bg-sky", "bg-blush"];

/** Polaroid-style photo grid. */
export function Polaroids({ urls }: { urls: string[] }) {
  if (!urls.length) return null;
  return (
    <div className="grid grid-cols-2 gap-3 px-1.5 pt-1">
      {urls.map((u, i) => (
        <a key={u} href={u} target="_blank"
          className={`block rounded-2xl border-2 border-edge bg-white p-1.5 pb-4 shadow-[0_3px_0_var(--color-lift)] ${TILT[i % 4]}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={u} alt="" className={`aspect-square w-full rounded-[10px] object-cover ${TINT[i % 4]}`} />
        </a>
      ))}
    </div>
  );
}

/** Small square photo links (tap to open full size). */
/** Photo thumbnails. `isLink={false}` renders plain images, for use inside another button (a tappable row). */
export function Thumbs({ urls, isLink = true }: { urls: string[]; isLink?: boolean }) {
  if (!urls.length) return null;
  if (!isLink) {
    return (
      <span className="flex flex-wrap gap-1.5">
        {urls.map((u) => (
          <span key={u} className="block size-11 overflow-hidden rounded-xl border-2 border-edge bg-white">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={u} alt="" className="size-full object-cover" />
          </span>
        ))}
      </span>
    );
  }
  return (
    <span className="flex flex-wrap gap-1.5">
      {urls.map((u) => (
        <a key={u} href={u} target="_blank" aria-label="Open photo"
          className="block size-11 overflow-hidden rounded-xl border-2 border-edge bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={u} alt="" className="size-full object-cover" />
        </a>
      ))}
    </span>
  );
}

export function fmtDate(d: string) {
  return new Date(d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString("en-PH", {
    month: "short", day: "numeric", year: "numeric",
  });
}

/** A page section heading (Medications, Doctor notes…): one size and spacing everywhere, spanning both columns. */
export const SectionHeading = ({ children }: { children: ReactNode }) => (
  <h2 className="px-1.5 pt-1 font-display text-xl font-semibold md:col-span-2">{children}</h2>
);
