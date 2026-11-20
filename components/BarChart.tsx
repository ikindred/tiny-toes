import type { DayValue } from "@/lib/analytics";

const HEIGHT = 56;
const BAR_W = 10;
const GAP = 4;
const MIN_BAR = 3;

/**
 * A small per-day bar chart (one bar per day, oldest first). Pure SVG, no chart library. The text alternative lists
 * every day's value, since the picture alone says nothing to a screen reader.
 */
export default function BarChart({ title, days, color, format, shortDay }: {
  title: string; days: DayValue[]; color: string; format: (value: number) => string; shortDay: (day: string) => string;
}) {
  const max = Math.max(...days.map((d) => d.value), 0);
  const width = days.length * (BAR_W + GAP) - GAP;
  const summary = `${title} per day: ${days.map((d) => `${shortDay(d.day)} ${format(d.value)}`).join(", ")}`;
  return (
    <figure className="space-y-1">
      <svg role="img" aria-label={summary} viewBox={`0 0 ${Math.max(width, BAR_W)} ${HEIGHT}`} preserveAspectRatio="none"
        className="h-14 w-full overflow-visible">
        <line x1="0" x2={Math.max(width, BAR_W)} y1={HEIGHT - 0.5} y2={HEIGHT - 0.5} stroke="var(--color-edge)" strokeWidth="1" />
        {days.map((d, i) => {
          const h = max === 0 || d.value === 0 ? 0 : Math.max(MIN_BAR, (d.value / max) * (HEIGHT - 4));
          return h === 0 ? null : (
            <rect key={d.day} x={i * (BAR_W + GAP)} y={HEIGHT - h} width={BAR_W} height={h} rx={3} fill={color} />
          );
        })}
      </svg>
      <figcaption className="flex justify-between text-[11px] font-semibold text-muted" aria-hidden="true">
        <span>{shortDay(days[0]?.day ?? "")}</span>
        {days.length > 1 && <span>{shortDay(days[days.length - 1].day)}</span>}
      </figcaption>
    </figure>
  );
}
