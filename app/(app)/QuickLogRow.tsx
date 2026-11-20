import { TZ, TZ_OFFSET, fmtLogTime, toLocalInput } from "@/lib/baby";
import { DIAPER_CHANGE_KIND, isDiaperChange } from "@/lib/diaper";
import { milkStatusLabel, type MilkBatchStatus } from "@/lib/milk-lifecycle";
import { describeMilk, logSelection, type MilkLog } from "@/lib/milk";
import { Thumbs } from "@/components/ui";
import { Icon } from "@/components/icons";
import MilkTrace from "@/components/MilkTrace";
import LogEditTrigger from "@/components/LogEditTrigger";
import { rowOpenLabel } from "@/lib/delete-flow";
import { milkHeadlineFromEvents } from "@/lib/milk-notices";
import { KIND_META, type QuickLogRecord } from "./quickKinds";

/**
 * One quick-log row: icon, time, kind (and milk details), note and photo thumbnails. Tapping it opens the log dialog in
 * edit mode (milk rows open their trace instead). `returnTo` is where saving an edit sends you back to.
 */
export default function QuickLogRow({ log, urls, babyId, returnTo, memberNames }: {
  log: QuickLogRecord; urls: Record<string, string>; babyId: string; returnTo: string;
  /** user id to name for "Logged by" on the milk timeline; null when the family has one member */
  memberNames?: Record<string, string> | null;
}) {
  const meta = KIND_META[log.kind];
  const photos = log.photo_paths.filter((p) => urls[p]).map((p) => ({ path: p, url: urls[p] }));
  const milk = log.kind === "milk" ? (log as unknown as MilkLog) : null;
  // A dry change already shows the diaper as its icon; a tagged pee or poop gets a small one beside its label.
  // Open milk shows its notice headline (action and deadline); the full notice is in the trace sheet.
  const statusLine = milk && !milk.milk_closed_at
    ? milkHeadlineFromEvents(milk.milk_type, log.milk_events, new Date(), TZ, TZ_OFFSET)
    : null;
  const isTagged = isDiaperChange(log) && log.kind !== DIAPER_CHANGE_KIND;

  const summary = (
    <>
        <span className={`flex size-9 flex-none items-center justify-center rounded-full ${meta.tone}`}>
          <Icon name={meta.icon} size={20} />
        </span>
        <span className="block min-w-0 flex-1">
          <span className="block text-sm font-extrabold">
            {meta.label} <span className="font-semibold text-muted">· {fmtLogTime(log.logged_at)}</span>
            {isTagged && (
              <span className="ml-1.5 inline-flex align-middle text-berry-ink">
                <Icon name="diaper" size={16} />
                <span className="sr-only">Diaper changed</span>
              </span>
            )}
          </span>
          {milk && (
            <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] font-semibold text-muted">
              <span>{describeMilk(logSelection(milk))}</span>
              {milk.milk_status && (
                <span className="rounded-full bg-lav px-2.5 py-0.5 text-xs font-extrabold text-[#5b3fa6]">
                  {milkStatusLabel(milk.milk_status as MilkBatchStatus)}
                </span>
              )}
              {log.milk_amount != null && <span>· {log.milk_amount} {log.milk_unit}</span>}
              {statusLine && <span>· {statusLine}</span>}
            </span>
          )}
          {log.kind === "feed" && log.milk_link_summary && (
            <span className="block"><span className="inline-flex rounded-full bg-lav px-2.5 py-0.5 text-xs font-extrabold text-[#5b3fa6]">{log.milk_link_summary}</span></span>
          )}
          {log.note && <span className="block break-words text-[13px] font-semibold text-muted">{log.note}</span>}
        </span>
    </>
  );

  const triggerCls = "flex w-full items-center gap-2.5 rounded-[20px] bg-[#fff9f5] p-3";
  const ariaLabel = rowOpenLabel(meta.label, fmtLogTime(log.logged_at));
  const target = {
    id: log.id, kind: log.kind, logged_at: log.logged_at, note: log.note, diaper_changed: log.diaper_changed,
    milk_link_summary: log.milk_link_summary, photos, initialTime: toLocalInput(log.logged_at), returnTo,
  };
  const content = (
    <>
      {summary}
      <Thumbs urls={photos.map((p) => p.url)} isLink={false} />
      <Icon name="chevron" size={20} className="flex-none text-muted" />
    </>
  );

  // The whole row is one button that opens its details sheet; removing a note happens inside that sheet, behind a confirm step.
  return (
    <li>
      {milk ? (
        <MilkTrace id={log.id} type={milk.milk_type} events={log.milk_events ?? []} corrections={log.milk_corrections ?? []} memberNames={memberNames}
          details={{ amount: log.milk_amount ?? null, unit: log.milk_unit ?? null, note: log.note, loggedAt: log.logged_at }} timeZone={TZ} utcOffset={TZ_OFFSET}
          ariaLabel={ariaLabel} className={triggerCls}>{content}</MilkTrace>
      ) : (
        <LogEditTrigger target={target} babyId={babyId} timeZone={TZ} ariaLabel={ariaLabel} className={triggerCls}>{content}</LogEditTrigger>
      )}
    </li>
  );
}
