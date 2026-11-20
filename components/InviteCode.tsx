import CopyButton from "./CopyButton";

const CODE = "whitespace-nowrap font-mono text-sm font-bold tabular-nums tracking-wider text-[#6b4a00]";

/**
 * The family's invite code with its Copy button, one design in every place it appears.
 * `chip` is the header's: a dashed pill with the code, a 12px gap, and the white button inset 4px from the edge.
 * `card` is the code pill and button in the Join card and the mobile menu. The code never wraps; on narrow screens the
 * button is just its icon.
 */
export default function InviteCode({ code, variant, className }: { code: string; variant: "chip" | "card"; className?: string }) {
  if (variant === "chip") {
    return (
      <span className={`inline-flex items-center gap-3 rounded-full border-2 border-dashed border-[#e9c77a] bg-butter py-1 pl-4 pr-1 ${className ?? ""}`}>
        <span className="flex items-baseline gap-2 whitespace-nowrap">
          <span className="text-xs font-bold text-[#6b4a00]">Invite code</span>
          <span className={CODE}>{code}</span>
        </span>
        <CopyButton text={code} label="Copy" ariaLabel="Copy invite code" className="border-transparent" />
      </span>
    );
  }
  return (
    <div className={`flex items-center gap-3 ${className ?? ""}`}>
      <span className={`${CODE} rounded-full border-2 border-dashed border-[#e9c77a] bg-butter px-4 py-2.5`}>{code}</span>
      <CopyButton text={code} label="Copy code" ariaLabel="Copy invite code" isCompact />
    </div>
  );
}
