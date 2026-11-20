import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import SleepDuration from "@/components/SleepDuration";
import ConfirmActionButton from "@/components/ConfirmActionButton";
import { Field, ghostBtn, inputCls } from "@/components/ui";
import { Icon } from "@/components/icons";
import { TZ, fmtLogTime, toLocalInput } from "@/lib/baby";
import { classifySleep } from "@/lib/sleep";
import { deleteSleep, updateSleep } from "./sleepActions";

export interface SleepHistoryItem {
  id: string; kind: "sleep"; logged_at: string; started_at: string; ended_at: string | null; note: string | null;
}

/** One sleep session in the timeline: start, end, duration, a Night or Nap chip, Edit (times and note) and Delete. */
export default function SleepRow({ session }: { session: SleepHistoryItem }) {
  const sleepKind = classifySleep(new Date(session.started_at), TZ);
  return (
    <li className="space-y-2 rounded-[20px] bg-[#fff9f5] p-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="flex size-9 flex-none items-center justify-center rounded-full bg-lav text-[#5b3fa6]">
          <Icon name="moon" size={20} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-extrabold">
            Sleep
            <span className="rounded-full bg-lav px-2.5 py-0.5 text-xs font-extrabold text-[#5b3fa6]">{sleepKind === "night" ? "Night" : "Nap"}</span>
            {!session.ended_at && <span className="rounded-full bg-butter px-2.5 py-0.5 text-xs font-extrabold text-[#6b4a00]">Sleeping now</span>}
          </p>
          <p className="text-[13px] font-semibold text-muted">
            {fmtLogTime(session.started_at)} to {session.ended_at ? fmtLogTime(session.ended_at) : "now"} ·{" "}
            <SleepDuration startedAt={session.started_at} endedAt={session.ended_at} />
          </p>
          {session.note && <p className="break-words text-[13px] font-semibold text-muted">{session.note}</p>}
        </div>
        <ConfirmActionButton action={deleteSleep} data={{ id: session.id }} className={ghostBtn} ariaLabel="Delete sleep session"
          title="Delete this sleep session?" message="It will be removed and won't count in sleep totals. This can't be undone.">
          Delete
        </ConfirmActionButton>
      </div>
      <details>
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 rounded-full border-2 border-edge bg-ground px-4 text-[13px] font-bold text-muted">
          <Icon name="edit" size={16} />Times / note
        </summary>
        <GuardedForm action={updateSleep} resetOnSuccess={false} className="mt-3 space-y-3">
          <input type="hidden" name="id" value={session.id} />
          <Field label="Fell asleep">
            <input type="datetime-local" name="started_at" required defaultValue={toLocalInput(session.started_at)} className={inputCls} />
          </Field>
          <Field label="Woke up (leave empty if still asleep)">
            <input type="datetime-local" name="ended_at" defaultValue={session.ended_at ? toLocalInput(session.ended_at) : ""} className={inputCls} />
          </Field>
          <Field label="Note">
            <input name="note" defaultValue={session.note ?? ""} className={inputCls} placeholder="Slept in the stroller…" />
          </Field>
          <SubmitButton>Save</SubmitButton>
        </GuardedForm>
      </details>
    </li>
  );
}
