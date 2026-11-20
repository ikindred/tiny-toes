import { notFound } from "next/navigation";
import AppShell from "@/components/AppShell";
import BabyAvatar from "@/components/BabyAvatar";
import LogNow from "@/components/LogNow";
import MilkWatchItem from "@/components/MilkWatchItem";
import MedicationScheduleFields from "@/components/MedicationScheduleFields";
import { Card, Details } from "@/components/ui";
import QuickLogRow from "../../(app)/QuickLogRow";
import MedicationCard from "../../(app)/health/MedicationCard";
import EntryGallery from "@/components/EntryGallery";
import PhotoStack from "@/components/PhotoStack";
import QuickHistoryView from "@/components/QuickHistoryView";
import { todayStr } from "@/lib/baby";
import GrowthView from "@/components/GrowthView";
import { AddMeasurementButton } from "@/components/MeasurementSheet";
import { AddAppointmentButton, AppointmentRowButton } from "@/components/AppointmentSheet";
import { Icon } from "@/components/icons";
import { MEDICATIONS, MILK_ITEMS, MILK_ROWS, QUICK_ROWS, LOG_NOW } from "./fixtures";

const TZ = "Asia/Manila";
const OFFSET = "+08:00";

/**
 * Development-only harness for scripts/check-overflow.mjs: the real shell and components with fixtures, no sign-in, so a
 * browser can measure layout at phone widths. It 404s in production. Views: today, quick, health.
 */
export default async function OverflowHarness({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { view = "today" } = await searchParams;

  const milkWatch = (
    <Card title="Milk watch" icon="milk" tone="lav">
      <ul className="space-y-2">
        {MILK_ITEMS.map((m) => (
          <li key={m.id}>
            <MilkWatchItem {...m} timeZone={TZ} utcOffset={OFFSET} />
          </li>
        ))}
      </ul>
    </Card>
  );
  const rows = (
    <ul className="space-y-2">
      {[...QUICK_ROWS, ...MILK_ROWS].map((log) => (
        <QuickLogRow key={log.id} log={log} urls={{}} babyId="baby" returnTo="/" />
      ))}
    </ul>
  );

  return (
    <AppShell name="Kyra Maria Isabella" ageText="2 months, 5 days old" inviteCode="ABC123"
      avatar={<BabyAvatar babyId="baby" babyName="Kyra" avatarUrl={null} hasPhoto={false} />}>
      {view === "today" && (
        <>
          <div className="md:col-span-2">
            <Card title="Quick log" icon="heart" tone="blush"><LogNow babyId="baby" timeZone={TZ} data={LOG_NOW} />{rows}</Card>
          </div>
          <div className="md:col-span-2">{milkWatch}</div>
        </>
      )}
      {view === "quick" && (
        <>
          <div className="md:col-span-2"><Card title="Quick log" icon="quick" tone="blush"><LogNow babyId="baby" timeZone={TZ} data={LOG_NOW} /></Card></div>
          <div className="md:col-span-2">{milkWatch}</div>
          <QuickHistoryView
            rows={[...QUICK_ROWS, ...MILK_ROWS].map((log) => ({
              id: log.id, kind: log.kind, logged_at: log.logged_at, diaper_changed: log.diaper_changed ?? null,
              node: <QuickLogRow log={log} urls={{}} babyId="baby" returnTo="/" />,
            }))}
            sleepMinutesByDay={{}} today={todayStr()} timeZone={TZ} pages={1} daysShown={7} hasOlder hasError={false} initialFilter={null} />
        </>
      )}
      {view === "diary" && (() => {
        const img = (n: number) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="480"><rect width="640" height="480" fill="hsl(${n * 50} 70% 80%)"/></svg>`)}`;
        const photos = Array.from({ length: 6 }, (_, i) => ({ id: `entry/photo-${i}.jpg`, full: img(i), thumb: img(i) }));
        return (
          <>
            <div className="flex min-h-11 items-center gap-3 rounded-[26px] border-2 border-edge bg-white px-4 py-3.5 md:col-span-2">
              <span className="block min-w-0 flex-1 break-words font-display text-lg font-semibold">A very long diary entry title that keeps going and going</span>
              <PhotoStack urls={photos.slice(0, 3).map((p) => p.thumb)} seeds={photos.slice(0, 3).map((p) => p.id)} total={7} label="7 photos" />
            </div>
            <div className="md:col-span-2"><EntryGallery photos={photos} title="First smile" /></div>
          </>
        );
      })()}
      {view === "growth" && (
        <>
          <div className="flex items-center justify-between gap-3 px-1.5 md:col-span-2">
            <h2 className="font-display text-xl font-semibold">Growth</h2>
            <AddMeasurementButton babyId="baby" today="2026-11-20" />
          </div>
          <GrowthView babyId="baby" today="2026-11-20" rows={[
            { id: "1", measured_on: "2026-08-01", weight_kg: 3.2, height_cm: 50, head_cm: 35, note: "Birth visit with a long note that goes on and on without stopping", photos: [] },
            { id: "2", measured_on: "2026-10-02", weight_kg: 4.5, height_cm: 54.5, head_cm: 37.4, note: null, photos: [] },
            { id: "3", measured_on: "2026-11-18", weight_kg: 5.12, height_cm: 58.5, head_cm: 39, note: null, photos: [] },
          ]} />
        </>
      )}
      {view === "calendar" && (
        <>
          <div className="flex items-center justify-between gap-3 px-1.5 md:col-span-2">
            <h2 className="font-display text-xl font-semibold">Appointments</h2>
            <div className="flex items-center gap-2">
              <a href="/api/calendar.ics" aria-label="Export" className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border-2 border-edge bg-white px-3 text-[13px] font-bold sm:px-4">
                <Icon name="download" size={18} /><span className="hidden sm:inline">Export</span>
              </a>
              <AddAppointmentButton today="2026-11-20" />
            </div>
          </div>
          <ul className="space-y-2 md:col-span-2">
            {[["1", "Pediatrician check-up with a very long clinic name that keeps going"], ["2", "Vaccine"]].map(([id, title]) => (
              <li key={id}>
                <AppointmentRowButton values={{ id, title, date: "2026-11-25", time: "09:00", location: "Clinic", notes: "Bring the booklet" }}
                  ariaLabel={`Open details for ${title}`} className="flex w-full items-center gap-3 rounded-[20px] bg-[#fff9f5] p-3">
                  <span className="flex size-14 flex-none flex-col items-center justify-center rounded-2xl bg-sky text-[#1f5e8c]"><span>25</span><span>NOV</span></span>
                  <span className="block min-w-0 flex-1 break-words text-sm font-extrabold">{title}</span>
                  <Icon name="chevron" size={20} className="flex-none text-muted" />
                </AppointmentRowButton>
              </li>
            ))}
          </ul>
        </>
      )}
      {view === "health" && (
        <>
          <Details summary="Schedule a medication">
            <MedicationScheduleFields initialTimes={["08:00", "12:00", "16:00", "20:00", "22:00"]} initialStart="2026-11-20" initialEnd="2026-11-26" initialEmail />
          </Details>
          {MEDICATIONS.map((m) => <MedicationCard key={m.id} med={m} urls={{}} />)}
        </>
      )}
    </AppShell>
  );
}
