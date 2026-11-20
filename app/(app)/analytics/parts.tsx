import type { ReactNode } from "react";
import { Card, type Tone } from "@/components/ui";
import type { IconName } from "@/components/icons";
import BarChart from "@/components/BarChart";
import type { DayValue } from "@/lib/analytics";

/** "Nov 14" for a YYYY-MM-DD day (the day is already local, so it is formatted without a timezone shift). */
export const shortDay = (day: string): string =>
  day ? new Date(`${day}T00:00:00Z`).toLocaleDateString("en-PH", { timeZone: "UTC", month: "short", day: "numeric" }) : "";

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: string }) {
  return (
    <div className="rounded-[20px] bg-[#fff9f5] p-3">
      <p className="text-xs font-bold text-muted">{label}</p>
      <p className="font-display text-2xl font-semibold leading-tight text-ink">{value}</p>
      {hint && <p className="text-xs font-semibold text-muted">{hint}</p>}
    </div>
  );
}

export const StatGrid = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-2 gap-2.5">{children}</div>;

/** A metric card: the headline numbers plus its per-day bars (or a friendly note when there is nothing yet). */
export function MetricCard({ title, icon, tone, total, perDay, days, color, format, empty }: {
  title: string; icon: IconName; tone: Tone; total: string; perDay?: string; days: DayValue[]; color: string;
  format: (value: number) => string; empty: string;
}) {
  const hasData = days.some((d) => d.value > 0);
  return (
    <Card title={title} icon={icon} tone={tone}>
      <StatGrid>
        <Stat label="Total" value={total} />
        {perDay !== undefined && <Stat label="Per day" value={perDay} />}
      </StatGrid>
      {hasData
        ? <BarChart title={title} days={days} color={color} format={format} shortDay={shortDay} />
        : <p className="text-sm font-semibold text-muted">{empty}</p>}
    </Card>
  );
}

export function FetchProblem() {
  return (
    <Card title="Couldn't load this" icon="alert" tone="butter">
      <p className="text-sm font-semibold text-muted">Something went wrong loading these numbers. Please reload the page.</p>
    </Card>
  );
}

/** Shown only when a query hit the page limit, so the numbers below are not silently short. */
export function TruncatedNote({ counts }: { counts: number[] }) {
  const shown = Math.max(0, ...counts);
  if (shown === 0) return null;
  return (
    <p role="status" className="rounded-[20px] border-2 border-dashed border-[#e9c77a] bg-butter px-4 py-2.5 text-[13px] font-bold text-[#6b4a00] md:col-span-2">
      Showing the most recent {shown.toLocaleString("en-PH")} entries. Older ones in this range are left out, so totals may be low.
    </p>
  );
}
