import { requireBaby, todayStr } from "@/lib/baby";
import { Card, Details, Field, btnCls, ghostBtn, inputCls } from "@/components/ui";
import { Icon } from "@/components/icons";
import { addAppointment, deleteRow } from "../actions";

export default async function Calendar() {
  const { supabase, baby } = await requireBaby();
  const { data } = await supabase.from("appointments").select("*").eq("baby_id", baby.id).order("starts_at");
  const now = Date.now();
  const upcoming = (data ?? []).filter((a) => new Date(a.starts_at).getTime() >= now);
  const past = (data ?? []).filter((a) => new Date(a.starts_at).getTime() < now).reverse();
  const fmt = (s: string) => new Date(s).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "full", timeStyle: "short" });

  const Row = ({ a, muted }: { a: NonNullable<typeof data>[number]; muted?: boolean }) => (
    <li className="flex items-start justify-between gap-2">
      <div>
        <p className={`text-sm font-extrabold ${muted ? "text-muted" : ""}`}>{a.title}</p>
        <p className="text-xs font-semibold text-muted">{fmt(a.starts_at)}{a.location && ` · ${a.location}`}</p>
        {a.notes && <p className="text-xs font-semibold text-muted">{a.notes}</p>}
      </div>
      <form action={deleteRow}><input type="hidden" name="table" value="appointments" /><input type="hidden" name="id" value={a.id} /><button className={ghostBtn}>Remove</button></form>
    </li>
  );

  return (
    <>
      <Details summary="Add appointment">
        <form action={addAppointment} className="space-y-3">
          <Field label="What"><input name="title" required className={inputCls} placeholder="Pediatrician check-up, vaccine…" /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Date"><input type="date" name="date" required defaultValue={todayStr()} className={inputCls} /></Field>
            <Field label="Time"><input type="time" name="time" defaultValue="09:00" className={inputCls} /></Field>
          </div>
          <Field label="Location"><input name="location" className={inputCls} /></Field>
          <Field label="Notes"><input name="notes" className={inputCls} /></Field>
          <button className={btnCls}>Save</button>
        </form>
      </Details>
      <a href="/api/calendar.ics" className="md:col-span-2 flex min-h-13 items-center justify-center gap-2 rounded-full border-2 border-edge bg-white text-[13px] font-extrabold shadow-[0_3px_0_var(--color-lift)]">
        <Icon name="download" size={18} />Export to Google / Apple Calendar
      </a>
      <Card title="Upcoming" icon="cal" tone="sky">
        {upcoming.length ? <ul className="space-y-3">{upcoming.map((a) => <Row key={a.id} a={a} />)}</ul> : <p className="text-sm font-semibold text-muted">Nothing scheduled.</p>}
      </Card>
      {past.length > 0 && <Card title="Past" icon="cal" tone="lav"><ul className="space-y-3">{past.map((a) => <Row key={a.id} a={a} muted />)}</ul></Card>}
    </>
  );
}
