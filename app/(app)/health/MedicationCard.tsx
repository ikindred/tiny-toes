import Link from "next/link";
import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import ConfirmActionButton from "@/components/ConfirmActionButton";
import { Icon } from "@/components/icons";
import { Card, Polaroids, fmtDate, ghostBtn } from "@/components/ui";
import { needsTime, parseStoredTimes } from "@/lib/med-schedule";
import { formatDoseTime } from "@/lib/notifications/windows";
import { deleteRow, stopMedication } from "../actions";

export interface MedicationCardData {
  id: string; name: string; dose: string | null; times: unknown; start_date: string; end_date: string | null;
  notes: string | null; active: boolean; photo_paths: string[]; email_reminder?: boolean | null;
}

/** One medication on the Health page: dose and times (or the "Set a time" prompt), photos, Edit, Stop and Delete. */
export default function MedicationCard({ med: m, urls }: { med: MedicationCardData; urls: Record<string, string> }) {
  return (
    <Card title={m.name} icon="pill" tone={m.active ? "mint" : "lav"}
          right={<span className="text-xs font-bold text-muted">{m.active ? "active" : "stopped"}</span>}>
          <p className="text-sm font-bold">
            {m.dose} · {needsTime(m.times) ? "no time set" : parseStoredTimes(m.times).times.map(formatDoseTime).join(", ")} · from {fmtDate(m.start_date)}{m.end_date && ` to ${fmtDate(m.end_date)}`}
          </p>
          {m.active && needsTime(m.times) && (
            <Link href={`/health/medications/${m.id}/edit`} className="flex min-h-11 items-center gap-2 rounded-2xl bg-butter px-3.5 text-[13px] font-extrabold text-[#6b4a00]">
              <Icon name="info" size={18} className="flex-none" />Set a time. No reminders are sent until you do.
            </Link>
          )}
          <p className="text-xs font-semibold text-muted">{m.email_reminder === false ? "Email reminders off" : "Email reminders on"}</p>
          {m.notes && <p className="text-[13px] font-semibold text-muted">{m.notes}</p>}
          <Polaroids urls={m.photo_paths.map((p: string) => urls[p]).filter(Boolean)} />
          <div className="flex flex-wrap gap-2">
            <Link href={`/health/medications/${m.id}/edit`} className={ghostBtn}>Edit</Link>
            {m.active && <GuardedForm action={stopMedication} busy="save"><input type="hidden" name="id" value={m.id} /><SubmitButton busy="save" className={ghostBtn}>Stop</SubmitButton></GuardedForm>}
            <ConfirmActionButton action={deleteRow} data={{ table: "medications", id: m.id }} className={ghostBtn}
              title="Delete this medication?"
              message={`${m.name}, its dose history and its photos will be removed. This can't be undone.`}>Delete</ConfirmActionButton>
          </div>
        </Card>
  );
}
