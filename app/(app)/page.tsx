import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import { Suspense } from "react";
import Link from "next/link";
import { requireBaby, todayStr, nowHHMM } from "@/lib/baby";
import { Card, ghostBtn, fmtDate, KindDot, type Kind } from "@/components/ui";
import { Icon } from "@/components/icons";
import { CardSkeleton } from "@/components/Skeletons";
import EmptyNote from "@/components/EmptyNote";
import { needsTime, usableTimes } from "@/lib/med-schedule";
import { formatDoseTime } from "@/lib/notifications/windows";
import { logDose } from "./actions";
import QuickLogCard from "./QuickLogCard";
import MilkWatchCard from "./MilkWatchCard";
import SleepCard from "./SleepCard";

/** Medications, appointments, latest measurement and recent diary: the Today cards that need their own queries. */
async function TodayDetails() {
  const { supabase, baby } = await requireBaby();
  const today = todayStr(), now = nowHHMM();

  const [meds, logs, appts, latest, recent] = await Promise.all([
    supabase.from("medications").select("*").eq("baby_id", baby.id).eq("active", true)
      .lte("start_date", today).or(`end_date.is.null,end_date.gte.${today}`),
    supabase.from("med_logs").select("medication_id,scheduled_time").eq("baby_id", baby.id).eq("scheduled_for", today),
    supabase.from("appointments").select("*").eq("baby_id", baby.id).gte("starts_at", new Date().toISOString())
      .order("starts_at").limit(3),
    supabase.from("measurements").select("*").eq("baby_id", baby.id).order("measured_on", { ascending: false }).limit(1),
    supabase.from("entries").select("id,title,kind,entry_date").eq("baby_id", baby.id)
      .order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(4),
  ]);

  const given = new Set((logs.data ?? []).map((l) => `${l.medication_id}|${l.scheduled_time}`));
  // Times are read defensively: a legacy value like "1" gives no doses here (the medication gets a "Set a time" prompt).
  const doses = (meds.data ?? []).flatMap((m) =>
    usableTimes(m.times).map((t) => ({ m, t, done: given.has(`${m.id}|${t}`) }))
  ).sort((a, b) => a.t.localeCompare(b.t));
  const needTime = (meds.data ?? []).filter((m) => needsTime(m.times));
  // The next dose still to give: the first undone one that isn't past due.
  const next = doses.find((d) => !d.done && d.t >= now);
  const m = latest.data?.[0];

  return (
    <>
      {doses.length > 0 || needTime.length > 0 ? (
        <Card title="Medications today" icon="pill" tone="mint">
        {needTime.map((m) => (
          <Link key={m.id} href={`/health/medications/${m.id}/edit`}
            className="flex min-h-11 items-center gap-2 rounded-2xl bg-butter px-3.5 text-[13px] font-extrabold text-[#6b4a00]">
            <Icon name="info" size={18} className="flex-none" />Set a time for {m.name}
          </Link>
        ))}
        {doses.length === 0 ? <p className="text-sm font-semibold text-muted">Nothing scheduled.</p> : (
          <ul className="space-y-2">
            {doses.map(({ m, t, done }) => {
              const overdue = !done && t < now;
              const isNext = next !== undefined && next.m.id === m.id && next.t === t;
              return (
                <li key={m.id + t}
                  className={`flex items-center justify-between gap-2 rounded-[20px] py-2 pl-3.5 pr-2 ${done ? "bg-stone-100" : overdue ? "bg-blush" : isNext ? "border-2 border-teal bg-mint" : "bg-[#fff9f5]"}`}>
                  <div>
                    <p className={`text-sm font-extrabold ${done ? "text-stone-500 line-through" : ""}`}>
                      {m.name} {m.dose && <span className="font-semibold text-muted">· {m.dose}</span>}
                    </p>
                    <p className={`text-xs ${overdue ? "font-extrabold text-alert" : isNext ? "font-extrabold text-teal" : "font-semibold text-muted"}`}>
                      <span className="mr-1 inline-flex rounded-full bg-white px-2 py-0.5 font-extrabold">{formatDoseTime(t)}</span>
                      {done ? "given" : overdue ? "overdue" : isNext ? "next up" : ""}
                    </p>
                  </div>
                  <GuardedForm action={logDose} busy="save">
                    <input type="hidden" name="medication_id" value={m.id} />
                    <input type="hidden" name="date" value={today} />
                    <input type="hidden" name="time" value={t} />
                    <input type="hidden" name="undo" value={String(done)} />
                    {done ? <SubmitButton busy="save" className={ghostBtn}>Undo</SubmitButton> : (
                      <SubmitButton busy="save" className="flex min-h-11 items-center gap-1.5 rounded-full bg-teal pl-3 pr-4 text-[13px] font-extrabold text-white shadow-[0_3px_0_#1e5443] active:translate-y-px active:shadow-none">
                        <Icon name="check" size={18} strokeWidth={3} />Given
                      </SubmitButton>
                    )}
                  </GuardedForm>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      ) : <EmptyNote>No medications scheduled today.</EmptyNote>}

      {appts.data && appts.data.length > 0 ? (
        <Card title="Next appointments" icon="cal" tone="sky" right={<Link href="/calendar">All</Link>}>
        <ul className="space-y-2 text-sm">
          {appts.data.map((a) => (
            <li key={a.id}>
              <span className="font-extrabold">{a.title}</span>
              <span className="font-semibold text-muted"> · {new Date(a.starts_at).toLocaleString("en-PH", { timeZone: "Asia/Manila", weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</span>
            </li>
          ))}
        </ul>
      </Card>
      ) : <EmptyNote>No upcoming appointments.</EmptyNote>}

      {m ? (
        <Card title="Latest measurement" icon="ruler" tone="butter" right={<Link href="/growth">Growth</Link>}>
        <p className="text-sm font-bold">{fmtDate(m.measured_on)} · {m.weight_kg ?? "–"} kg · {m.height_cm ?? "–"} cm · head {m.head_cm ?? "–"} cm</p>
      </Card>
      ) : <EmptyNote>No measurements yet.</EmptyNote>}

      {recent.data && recent.data.length > 0 ? (
        <Card title="Recent diary" icon="diary" tone="lav" right={<Link href="/diary">Diary</Link>}>
        <ul className="space-y-2.5 text-sm">
          {(recent.data ?? []).map((e) => (
            <li key={e.id} className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 font-bold"><KindDot kind={e.kind as Kind} />{e.title}</span>
              <span className="flex-none text-xs font-semibold text-muted">{fmtDate(e.entry_date)}</span>
            </li>
          ))}
        </ul>
      </Card>
      ) : <EmptyNote>No diary entries yet. Add the first memory!</EmptyNote>}
    </>
  );
}

async function QuickLogSection() {
  const { supabase, baby } = await requireBaby();
  return <QuickLogCard supabase={supabase} baby={baby} />;
}

async function MilkSection() {
  const { supabase, baby } = await requireBaby();
  return <MilkWatchCard supabase={supabase} baby={baby} />;
}

async function SleepSection() {
  const { supabase, baby } = await requireBaby();
  return <SleepCard supabase={supabase} baby={baby} />;
}

/**
 * The page returns at once and each section loads in its own Suspense boundary, so their queries start together
 * (the baby is already resolved and shared with the layout) instead of one section waiting on another.
 */
export default async function Today() {
  return (
    <>
      <div className="md:col-span-2">
        <Suspense fallback={<CardSkeleton icon="heart" rows={3} />}><QuickLogSection /></Suspense>
      </div>
      <div className="md:col-span-2">
        <Suspense fallback={<CardSkeleton icon="milk" rows={1} />}><MilkSection /></Suspense>
      </div>
      <div className="md:col-span-2">
        <Suspense fallback={<CardSkeleton icon="moon" rows={1} />}><SleepSection /></Suspense>
      </div>
      <Suspense fallback={<>
        <CardSkeleton icon="pill" rows={2} /><CardSkeleton icon="cal" rows={2} />
        <CardSkeleton icon="ruler" rows={1} /><CardSkeleton icon="diary" rows={3} />
      </>}>
        <TodayDetails />
      </Suspense>
    </>
  );
}
