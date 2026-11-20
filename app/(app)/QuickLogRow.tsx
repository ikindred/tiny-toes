import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import Link from "next/link";
import { TZ, fmtLogTime, toLocalInput } from "@/lib/baby";
import { DIAPER_CHANGE_KIND, isDiaperChange, isDiaperTaggable } from "@/lib/diaper";
import DiaperChip from "@/components/DiaperChip";
import { milkStatusLabel, type MilkBatchStatus } from "@/lib/milk-lifecycle";
import { describeMilk, logSelection, type MilkLog } from "@/lib/milk";
import { Field, Thumbs, ghostBtn, inputCls } from "@/components/ui";
import { Icon } from "@/components/icons";
import ConfirmActionButton from "@/components/ConfirmActionButton";
import ExistingPhotos from "@/components/ExistingPhotos";
import PhotoPicker from "@/components/PhotoPicker";
import FeedMilkPicker from "@/components/FeedMilkPicker";
import { deleteQuickLog, updateQuickLog } from "./actions";
import { KIND_META, type QuickLogRecord } from "./quickKinds";

/**
 * One quick-log row: icon, time, kind (and milk details), note, photo thumbnails, Edit and Delete.
 * Used by the Today card and the Quick notes history. `returnTo` is where saving an edit sends you back to.
 */
export default function QuickLogRow({ log, urls, babyId, editId, returnTo }: {
  log: QuickLogRecord; urls: Record<string, string>; babyId: string; editId?: string; returnTo: string;
}) {
  const meta = KIND_META[log.kind];
  const photos = log.photo_paths.filter((p) => urls[p]).map((p) => ({ path: p, url: urls[p] }));
  const milk = log.kind === "milk" ? (log as unknown as MilkLog) : null;
  const isTaggable = isDiaperTaggable(log.kind);
  // A dry change already shows the diaper as its icon; a tagged pee or poop gets a small one beside its label.
  const isTagged = isDiaperChange(log) && log.kind !== DIAPER_CHANGE_KIND;

  return (
    <li className="space-y-2 rounded-[20px] bg-[#fff9f5] p-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className={`flex size-9 flex-none items-center justify-center rounded-full ${meta.tone}`}>
          <Icon name={meta.icon} size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-extrabold">
            {meta.label} <span className="font-semibold text-muted">· {fmtLogTime(log.logged_at)}</span>
            {isTagged && (
              <span className="ml-1.5 inline-flex align-middle text-berry-ink">
                <Icon name="diaper" size={16} />
                <span className="sr-only">Diaper changed</span>
              </span>
            )}
          </p>
          {milk && (
            <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-[13px] font-semibold text-muted">
              <span>{describeMilk(logSelection(milk))}</span>
              {milk.milk_status && (
                <span className="rounded-full bg-lav px-2.5 py-0.5 text-xs font-extrabold text-[#5b3fa6]">
                  {milkStatusLabel(milk.milk_status as MilkBatchStatus)}
                </span>
              )}
              {!milk.milk_closed_at && <span>· Discard by {fmtLogTime(milk.discard_by)}</span>}
            </p>
          )}
          {log.kind === "feed" && log.milk_link_summary && (
            <p><span className="inline-flex rounded-full bg-lav px-2.5 py-0.5 text-xs font-extrabold text-[#5b3fa6]">{log.milk_link_summary}</span></p>
          )}
          {log.note && <p className="break-words text-[13px] font-semibold text-muted">{log.note}</p>}
        </div>
        <Thumbs urls={photos.map((p) => p.url)} />
        <ConfirmActionButton action={deleteQuickLog} data={{ id: log.id }} className={ghostBtn} ariaLabel={`Delete ${meta.label} log`}
          title={`Delete this ${meta.label.toLowerCase()} log?`}
          message="The log and any photos on it will be removed. This can't be undone.">
          Delete
        </ConfirmActionButton>
      </div>
      {isTaggable && <DiaperChip id={log.id} isOn={Boolean(log.diaper_changed)} />}
      {!milk && (
        <details open={editId === log.id}>
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-full border-2 border-edge bg-ground px-4 text-[13px] font-bold text-muted">
            <Icon name="edit" size={16} />Note / photo / time
          </summary>
          <GuardedForm action={updateQuickLog} className="mt-3 space-y-3">
            <input type="hidden" name="id" value={log.id} />
            <input type="hidden" name="return_to" value={returnTo} />
            <Field label="Time">
              <input type="datetime-local" name="logged_at" required defaultValue={toLocalInput(log.logged_at)} className={inputCls} />
            </Field>
            <Field label="Note">
              <input name="note" defaultValue={log.note ?? ""} className={inputCls} placeholder="120 mL, runny, rash…" />
            </Field>
            {isTaggable && (
              <>
                <input type="hidden" name="diaper_field" value="1" />
                <label className="relative inline-block">
                  <input type="checkbox" name="diaper_changed" defaultChecked={Boolean(log.diaper_changed)} className="peer sr-only" />
                  <span className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border-2 border-edge bg-white px-4 text-[13px] font-bold text-muted peer-checked:border-berry peer-checked:bg-blush peer-checked:text-berry-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-berry">
                    <Icon name="diaper" size={16} />Changed diaper
                  </span>
                </label>
              </>
            )}
            {log.kind === "feed" && <FeedMilkPicker linkedSummary={log.milk_link_summary ?? null} timeZone={TZ} />}
            <ExistingPhotos photos={photos} name="removed" />
            <PhotoPicker babyId={babyId} name="photos" />
            <div className="flex gap-2">
              <SubmitButton>Save</SubmitButton>
              <Link href={returnTo} className={ghostBtn}>Cancel</Link>
            </div>
          </GuardedForm>
        </details>
      )}
    </li>
  );
}
