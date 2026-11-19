import { TZ } from "@/lib/baby";
import GuardedForm from "@/components/GuardedForm";
import QuickLogButton from "@/components/QuickLogButton";
import MilkSheet from "@/components/MilkSheet";
import { addQuickLog } from "./actions";
import { QUICK_KINDS } from "./quickKinds";

/** The pee / poop / feed one-tap buttons plus the Milk tile. `returnTo` is where logging sends you back to. */
export default function QuickLogButtons({ babyId, returnTo }: { babyId: string; returnTo: string }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {QUICK_KINDS.map((k) => (
        <GuardedForm key={k.kind} action={addQuickLog}>
          <input type="hidden" name="kind" value={k.kind} />
          <input type="hidden" name="return_to" value={returnTo} />
          <QuickLogButton label={k.label} icon={k.icon} toneCls={k.tone} />
        </GuardedForm>
      ))}
      <MilkSheet babyId={babyId} tz={TZ} variant="tile" />
    </div>
  );
}
