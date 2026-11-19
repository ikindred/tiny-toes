"use client";
import { useActionState } from "react";
import { resendInvite, revokeInvite, type InviteState } from "@/app/(app)/family/actions";
import { ghostBtn } from "./ui";
import SubmitButton from "./SubmitButton";
import CopyLinkPanel from "./CopyLinkPanel";
import ConfirmActionButton from "./ConfirmActionButton";

const IDLE: InviteState = { status: "idle" };

/** One pending invitation: who, when, time left, plus Resend (rotates the link) and Revoke (confirm first). */
export default function PendingInviteRow({ id, email, relationship, sentLabel, daysLeft, isExpired }: {
  id: string; email: string; relationship: string; sentLabel: string; daysLeft: number; isExpired: boolean;
}) {
  const [state, action] = useActionState(resendInvite, IDLE);
  const expiry = isExpired ? "Expired" : `Expires in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`;
  return (
    <li className="space-y-2 rounded-[20px] bg-[#fff9f5] p-3">
      <div>
        <p className="break-all text-sm font-extrabold">{email}</p>
        <p className="text-[13px] font-semibold text-muted">
          {relationship} · Sent {sentLabel} · <span className={isExpired ? "font-extrabold text-alert" : undefined}>{expiry}</span>
        </p>
      </div>
      {state.status === "error" && <p role="alert" className="text-xs font-bold text-alert">{state.message}</p>}
      {state.status === "sent" && <CopyLinkPanel url={state.url} message={state.message} isEmailSent={state.emailSent} />}
      <div className="flex flex-wrap items-center gap-2">
        <form action={action}>
          <input type="hidden" name="id" value={id} />
          <SubmitButton pendingLabel="Resending…" className={ghostBtn}>Resend</SubmitButton>
        </form>
        <ConfirmActionButton action={revokeInvite} data={{ id }} className={ghostBtn} confirmLabel="Revoke"
          title="Revoke this invitation?"
          message={`The link sent to ${email} will stop working. You can invite them again later.`}>
          Revoke
        </ConfirmActionButton>
      </div>
    </li>
  );
}
