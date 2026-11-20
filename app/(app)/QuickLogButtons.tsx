import { TZ } from "@/lib/baby";
import GuardedForm from "@/components/GuardedForm";
import QuickLogButton from "@/components/QuickLogButton";
import MilkSheet from "@/components/MilkSheet";
import { addQuickLog } from "./actions";
import { ONE_TAP_BUTTONS } from "./quickKinds";

/** The pee / poop / feed one-tap buttons plus the Milk tile. `returnTo` is where logging sends you back to. */
export default function QuickLogButtons({ babyId, returnTo }: { babyId: string; returnTo: string }) {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
      {ONE_TAP_BUTTONS.map((k) => (
        <GuardedForm key={k.kind} action={addQuickLog}>
          <input type="hidden" name="kind" value={k.kind} />
          <input type="hidden" name="return_to" value={returnTo} />
          <QuickLogButton label={k.label} icon={k.icon} toneCls={k.tone} />
        </GuardedForm>
      ))}
      <MilkSheet babyId={babyId} tz={TZ} />
    </div>
  );
}
