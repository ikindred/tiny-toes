import { TZ, TZ_OFFSET, fmtLogTime, toLocalInput } from "@/lib/baby";
import { DIAPER_CHANGE_KIND, isDiaperChange } from "@/lib/diaper";
import { milkStatusLabel, type MilkBatchStatus } from "@/lib/milk-lifecycle";
import { describeMilk, logSelection, type MilkLog } from "@/lib/milk";
import { Thumbs, ghostBtn } from "@/components/ui";
import { Icon } from "@/components/icons";
import ConfirmActionButton from "@/components/ConfirmActionButton";
import MilkTrace from "@/components/MilkTrace";
import LogEditTrigger from "@/components/LogEditTrigger";
import { liveEvents } from "@/lib/milk-rows";
import { deleteQuickLog } from "./actions";
import { KIND_META, type QuickLogRecord } from "./quickKinds";

/**
 * One quick-log row: icon, time, kind (and milk details), note and photo thumbnails. Tapping it opens the log dialog in
 * edit mode (milk rows open their trace instead). `returnTo` is where saving an edit sends you back to.
 */
export default function QuickLogRow({ log, urls, babyId, returnTo }: {
  log: QuickLogRecord; urls: Record<string, string>; babyId: string; returnTo: string;
}) {
  const meta = KIND_META[log.kind];
  const photos = log.photo_paths.filter((p) => urls[p]).map((p) => ({ path: p, url: urls[p] }));
  const milk = log.kind === "milk" ? (log as unknown as MilkLog) : null;
  // A milk batch with more than its first step carries a history that the delete would erase.
  const hasTrace = milk !== null && liveEvents(log.milk_events).length > 1;
  // A dry change already shows the diaper as its icon; a tagged pee or poop gets a small one beside its label.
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
              {!milk.milk_closed_at && <span>· Discard by {fmtLogTime(milk.discard_by)}</span>}
            </span>
          )}
          {log.kind === "feed" && log.milk_link_summary && (
            <span className="block"><span className="inline-flex rounded-full bg-lav px-2.5 py-0.5 text-xs font-extrabold text-[#5b3fa6]">{log.milk_link_summary}</span></span>
          )}
          {log.note && <span className="block break-words text-[13px] font-semibold text-muted">{log.note}</span>}
        </span>
    </>
  );

  const triggerCls = "flex min-w-0 flex-1 basis-0 items-center gap-2.5 rounded-2xl";
  const target = {
    id: log.id, kind: log.kind, logged_at: log.logged_at, note: log.note, diaper_changed: log.diaper_changed,
    milk_link_summary: log.milk_link_summary, photos, initialTime: toLocalInput(log.logged_at), returnTo,
  };

  return (
    <li className="rounded-[20px] bg-[#fff9f5] p-3">
      <div className="flex flex-wrap items-center gap-2.5">
        {milk ? (
          <MilkTrace id={log.id} type={milk.milk_type} events={log.milk_events ?? []} timeZone={TZ} utcOffset={TZ_OFFSET} className={triggerCls}>
            {summary}
          </MilkTrace>
        ) : (
          <LogEditTrigger target={target} babyId={babyId} timeZone={TZ} className={triggerCls}>{summary}</LogEditTrigger>
        )}
        <Thumbs urls={photos.map((p) => p.url)} />
        {milk && (
          <ConfirmActionButton action={deleteQuickLog} data={{ id: log.id }} className={ghostBtn} ariaLabel={`Delete ${meta.label} log`}
            title={hasTrace ? "Delete this milk and its whole trace?" : `Delete this ${meta.label.toLowerCase()} log?`}
            message={hasTrace
              ? "Every step in its history and any photos will be removed. If a feed note used this milk, the delete is refused. This can't be undone."
              : "The log and any photos on it will be removed. This can't be undone."}>
            Delete
          </ConfirmActionButton>
        )}
      </div>
    </li>
  );
}
