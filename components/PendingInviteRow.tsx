"use client";
import { useState } from "react";
import { resendInvite, revokeInvite, type InviteState } from "@/app/(app)/family/actions";
import type { ActionResult } from "@/lib/action-result";
import { ghostBtn } from "./ui";
import GuardedForm from "./GuardedForm";
import SubmitButton from "./SubmitButton";
import CopyLinkPanel from "./CopyLinkPanel";
import ConfirmActionButton from "./ConfirmActionButton";

const IDLE: InviteState = { status: "idle" };
type SentInvite = Extract<InviteState, { status: "sent" }>;

/** One pending invitation: who, when, time left, plus Resend (rotates the link) and Cancel invite (confirm first). */
export default function PendingInviteRow({ id, email, relationship, sentLabel, daysLeft, isExpired }: {
  id: string; email: string; relationship: string; sentLabel: string; daysLeft: number; isExpired: boolean;
}) {
  const [sent, setSent] = useState<SentInvite | null>(null);
  const expiry = isExpired ? "Expired" : `Expires in ${daysLeft} ${daysLeft === 1 ? "day" : "days"}`;

  async function resend(formData: FormData): Promise<ActionResult> {
    const result = await resendInvite(IDLE, formData);
    if (result.status === "error") return { error: result.message };
    if (result.status === "sent") setSent(result);
    return { ok: true };
  }

  return (
    <li className="space-y-2 rounded-[20px] bg-[#fff9f5] p-3">
      <div>
        <p className="break-all text-sm font-extrabold">{email}</p>
        <p className="text-[13px] font-semibold text-muted">
          {relationship} · Sent {sentLabel} · <span className={isExpired ? "font-extrabold text-alert" : undefined}>{expiry}</span>
        </p>
      </div>
      {sent && <CopyLinkPanel url={sent.url} message={sent.message} isEmailSent={sent.emailSent} />}
      <div className="flex flex-wrap items-center gap-2">
        <GuardedForm action={resend} busy="sendInvite" resetOnSuccess={false}>
          <input type="hidden" name="id" value={id} />
          <SubmitButton busy="sendInvite" className={ghostBtn}>Resend</SubmitButton>
        </GuardedForm>
        <ConfirmActionButton action={revokeInvite} data={{ id }} className={ghostBtn} confirmLabel="Cancel invite"
          title="Cancel this invitation?"
          message={`The link sent to ${email} will stop working. You can invite them again later.`}>
          Cancel invite
        </ConfirmActionButton>
      </div>
    </li>
  );
}
