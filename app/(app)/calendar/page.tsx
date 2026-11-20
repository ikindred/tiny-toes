import { requireBaby, todayStr, TZ } from "@/lib/baby";
import { Icon } from "@/components/icons";
import EmptyNote from "@/components/EmptyNote";
import { AddAppointmentButton, AppointmentRowButton } from "@/components/AppointmentSheet";
import { GROUP_LABEL, GROUP_ORDER, dateBlock, groupAppointments, localParts, timeLabel, type AppointmentGroup } from "@/lib/appointments";

interface AppointmentRecord { id: string; title: string; starts_at: string; location: string | null; notes: string | null }

function Row({ a, isMuted }: { a: AppointmentRecord; isMuted: boolean }) {
  const block = dateBlock(a.starts_at, TZ);
  const parts = localParts(a.starts_at, TZ);
  const when = [timeLabel(a.starts_at, TZ), a.location].filter(Boolean).join(" · ");
  return (
    <li>
      <AppointmentRowButton
        values={{ id: a.id, title: a.title, date: parts.date, time: parts.time, location: a.location ?? "", notes: a.notes ?? "" }}
        ariaLabel={`Open details for ${a.title}, ${block.month} ${block.day}, ${timeLabel(a.starts_at, TZ)}`}
        className="flex w-full items-center gap-3 rounded-[20px] bg-[#fff9f5] p-3">
        <span className={`flex size-14 flex-none flex-col items-center justify-center rounded-2xl ${isMuted ? "bg-lav text-[#5b3fa6]" : "bg-sky text-[#1f5e8c]"}`}>
          <span className="font-display text-xl font-semibold leading-none">{block.day}</span>
          <span className="text-[10px] font-extrabold tracking-wide">{block.month}</span>
        </span>
        <span className="block min-w-0 flex-1">
          <span className={`block break-words text-sm font-extrabold ${isMuted ? "text-muted" : ""}`}>{a.title}</span>
          <span className="block break-words text-[13px] font-semibold text-muted">{when}</span>
          {a.notes && <span className="block break-words text-[13px] font-semibold text-muted">{a.notes}</span>}
        </span>
        <Icon name="chevron" size={20} className="flex-none text-muted" />
      </AppointmentRowButton>
    </li>
  );
}

function Group({ group, rows }: { group: AppointmentGroup; rows: AppointmentRecord[] }) {
  if (!rows.length) return null;
  const list = <ul className="space-y-2">{rows.map((a) => <Row key={a.id} a={a} isMuted={group === "past"} />)}</ul>;
  if (group === "past") {
    return (
      <details className="rounded-[20px] border-2 border-edge bg-white">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3.5 text-sm font-extrabold">
          {GROUP_LABEL[group]}
          <span className="rounded-full bg-lav px-2.5 py-0.5 text-xs font-extrabold text-[#5b3fa6]">{rows.length}</span>
        </summary>
        <div className="p-2">{list}</div>
      </details>
    );
  }
  return (
    <section className="space-y-2">
      <h3 className="px-1.5 text-xs font-bold text-muted">{GROUP_LABEL[group]}</h3>
      {list}
    </section>
  );
}

export default async function Calendar() {
  const { supabase, baby } = await requireBaby();
  const { data, error } = await supabase.from("appointments").select("id,title,starts_at,location,notes").eq("baby_id", baby.id).order("starts_at");
  const groups = groupAppointments((data ?? []) as AppointmentRecord[], new Date(), TZ);
  const hasAny = (data ?? []).length > 0;

  return (
    <>
      <div className="flex items-center justify-between gap-3 px-1.5 md:col-span-2">
        <h2 className="font-display text-xl font-semibold">Appointments</h2>
        <div className="flex items-center gap-2">
          <a href="/api/calendar.ics" aria-label="Export to Google or Apple Calendar"
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border-2 border-edge bg-white px-3 text-[13px] font-bold text-ink hover:bg-ground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-berry sm:px-4">
            <Icon name="download" size={18} /><span className="hidden sm:inline">Export</span>
          </a>
          <AddAppointmentButton today={todayStr()} />
        </div>
      </div>

      {error && <EmptyNote>Couldn&apos;t load appointments. Please reload the page.</EmptyNote>}
      {!error && !hasAny && <EmptyNote>No appointments yet.</EmptyNote>}
      {hasAny && (
        <div className="space-y-6 md:col-span-2">
          {GROUP_ORDER.map((g) => <Group key={g} group={g} rows={groups[g]} />)}
        </div>
      )}
    </>
  );
}
