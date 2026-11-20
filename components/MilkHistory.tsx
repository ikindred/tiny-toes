import { describeStepLine, type DerivedStep } from "@/lib/milk-lifecycle";
import { stepKey } from "@/lib/milk-rows";
import type { MilkType } from "@/lib/milk";

/**
 * Every step of a milk batch with its time, storage state and the discard-by at that step, and a "(from a feed note)"
 * label on steps a feed created. Shared by the Milk watch card and the Milk trace sheet.
 */
export default function MilkHistory({ type, steps, feedKeys, now, timeZone }: {
  type: MilkType; steps: readonly DerivedStep[]; feedKeys: ReadonlySet<string>; now: Date; timeZone: string;
}) {
  return (
    <ol className="space-y-1.5 pb-1 pt-1 text-[13px] font-semibold">
      {steps.map((s, i) => (
        <li key={`${s.kind}-${i}`}>
          {describeStepLine(type, s, now, timeZone)}
          {feedKeys.has(stepKey(s)) && <span className="text-muted"> (from a feed note)</span>}
        </li>
      ))}
    </ol>
  );
}
