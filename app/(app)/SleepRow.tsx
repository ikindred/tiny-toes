import SleepEditTrigger from "@/components/SleepEditSheet";
import SleepDuration from "@/components/SleepDuration";
import { Icon } from "@/components/icons";
import { TZ, fmtLogTime, toLocalInput } from "@/lib/baby";
import { rowOpenLabel } from "@/lib/delete-flow";
import { classifySleep } from "@/lib/sleep";

export interface SleepHistoryItem {
  id: string; kind: "sleep"; logged_at: string; started_at: string; ended_at: string | null; note: string | null;
}

/** One sleep session in the timeline: start, end, duration and a Night or Nap chip. The whole row opens its details sheet. */
export default function SleepRow({ session }: { session: SleepHistoryItem }) {
  const sleepKind = classifySleep(new Date(session.started_at), TZ);
  return (
    <li>
      <SleepEditTrigger
        target={{
          id: session.id, startedAtLocal: toLocalInput(session.started_at),
          endedAtLocal: session.ended_at ? toLocalInput(session.ended_at) : "", note: session.note ?? "",
        }}
        ariaLabel={rowOpenLabel("Sleep", fmtLogTime(session.started_at))}
        className="flex w-full items-center gap-2.5 rounded-[20px] bg-[#fff9f5] p-3">
        <span className="flex size-9 flex-none items-center justify-center rounded-full bg-lav text-[#5b3fa6]">
          <Icon name="moon" size={20} />
        </span>
        <span className="block min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm font-extrabold">
            Sleep
            <span className="rounded-full bg-lav px-2.5 py-0.5 text-xs font-extrabold text-[#5b3fa6]">{sleepKind === "night" ? "Night" : "Nap"}</span>
            {!session.ended_at && <span className="rounded-full bg-butter px-2.5 py-0.5 text-xs font-extrabold text-[#6b4a00]">Sleeping now</span>}
          </span>
          <span className="block text-[13px] font-semibold text-muted">
            {fmtLogTime(session.started_at)} to {session.ended_at ? fmtLogTime(session.ended_at) : "now"} ·{" "}
            <SleepDuration startedAt={session.started_at} endedAt={session.ended_at} />
          </span>
          {session.note && <span className="block break-words text-[13px] font-semibold text-muted">{session.note}</span>}
        </span>
        <Icon name="chevron" size={20} className="flex-none text-muted" />
      </SleepEditTrigger>
    </li>
  );
}
