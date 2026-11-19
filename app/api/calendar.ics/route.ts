import { requireBaby } from "@/lib/baby";
import { APP_NAME } from "@/lib/brand";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/[,;]/g, (m) => "\\" + m).replace(/\r?\n/g, "\\n");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export async function GET() {
  const { supabase, baby } = await requireBaby();
  const [{ data: appts }, { data: meds }] = await Promise.all([
    supabase.from("appointments").select("*").eq("baby_id", baby.id),
    supabase.from("medications").select("*").eq("baby_id", baby.id).eq("active", true),
  ]);
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", `PRODID:-//${APP_NAME}//EN`, `X-WR-CALNAME:${esc(baby.name)} – ${esc(APP_NAME)}`];

  for (const a of appts ?? []) {
    const s = new Date(a.starts_at), e = new Date(s.getTime() + 3600_000);
    lines.push("BEGIN:VEVENT", `UID:${a.id}@app.local`, `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(s)}`, `DTEND:${stamp(e)}`, `SUMMARY:${esc(`${baby.name}: ${a.title}`)}`);
    if (a.location) lines.push(`LOCATION:${esc(a.location)}`);
    if (a.notes) lines.push(`DESCRIPTION:${esc(a.notes)}`);
    lines.push("BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Reminder", "TRIGGER:-PT1H", "END:VALARM", "END:VEVENT");
  }

  // medications as recurring daily events (floating local time)
  for (const m of meds ?? []) {
    for (const t of m.times as string[]) {
      const [hh, mm] = t.split(":");
      const day = (m.start_date as string).replace(/-/g, "");
      lines.push("BEGIN:VEVENT", `UID:${m.id}-${hh}${mm}@app.local`, `DTSTAMP:${stamp(new Date())}`,
        `DTSTART:${day}T${hh}${mm}00`, `DTEND:${day}T${hh}${mm}00`,
        m.end_date ? `RRULE:FREQ=DAILY;UNTIL=${(m.end_date as string).replace(/-/g, "")}T235959` : "RRULE:FREQ=DAILY",
        `SUMMARY:${esc(`${baby.name}: ${m.name}${m.dose ? " " + m.dose : ""}`)}`,
        "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Medication", "TRIGGER:PT0S", "END:VALARM", "END:VEVENT");
    }
  }
  lines.push("END:VCALENDAR");
  return new Response(lines.join("\r\n"), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": 'attachment; filename="tiny-toes.ics"' },
  });
}
