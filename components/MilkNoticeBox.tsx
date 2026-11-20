import { NOTICE_COLORS, type MilkNotice } from "@/lib/milk-notices";

/**
 * The one notice for a live milk batch: headline (action and deadline), one calm sentence, and a collapsed "Why this
 * time?" with the arithmetic. Calm is neutral, soon is the butter caution style, only expired is red. All wording
 * comes from lib/milk-notices.ts.
 */
export default function MilkNoticeBox({ notice }: { notice: MilkNotice }) {
  const colors = NOTICE_COLORS[notice.tone];
  return (
    <div className="space-y-1 rounded-2xl border-2 px-3.5 py-2.5" style={{ backgroundColor: colors.background, borderColor: colors.border }}>
      <p className="text-sm font-extrabold" style={{ color: colors.headline }}>{notice.headline}</p>
      <p className="text-[13px] font-semibold leading-snug" style={{ color: colors.detail }}>{notice.detail}</p>
      <details>
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-[13px] font-bold underline" style={{ color: colors.detail }}>
          Why this time?
        </summary>
        <p className="pb-1 text-[13px] font-semibold leading-snug" style={{ color: colors.detail }}>{notice.why}</p>
      </details>
    </div>
  );
}
