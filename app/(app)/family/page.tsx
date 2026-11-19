import { requireBaby } from "@/lib/baby";
import { Card, fmtDate } from "@/components/ui";
import InviteForm from "@/components/InviteForm";
import PendingInviteRow from "@/components/PendingInviteRow";
import { daysLeftNow, statusNow } from "@/lib/invite-shared";

export default async function Family() {
  const { supabase, user, baby } = await requireBaby();
  const [membersRes, invitesRes] = await Promise.all([
    supabase.from("baby_members").select("user_id,display_name,relationship,created_at")
      .eq("baby_id", baby.id).order("created_at"),
    // Explicit columns: members can't read token_hash.
    supabase.from("invitations").select("id,email,relationship,created_at,sent_at,expires_at,accepted_at,revoked_at")
      .eq("baby_id", baby.id).is("accepted_at", null).is("revoked_at", null).order("created_at", { ascending: false }),
  ]);
  const members = membersRes.data ?? [];
  const invites = invitesRes.data ?? [];

  return (
    <>
      <Card title="Family" icon="family" tone="mint">
        <ul className="space-y-2">
          {members.map((m) => (
            <li key={m.user_id} className="flex items-center justify-between gap-2 rounded-[20px] bg-[#fff9f5] p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold">{m.display_name || "Parent"}</p>
                <p className="text-[13px] font-semibold text-muted">{m.relationship ?? "Parent"}</p>
              </div>
              {m.user_id === user.id && (
                <span className="flex-none rounded-full bg-blush px-3 py-1 text-xs font-extrabold text-berry-ink">You</span>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Invite a parent" icon="plus" tone="blush">
        <p className="text-sm font-semibold leading-relaxed text-muted">
          They&apos;ll get an email with a link to create an account (or sign in) and join {baby.name}&apos;s diary.
        </p>
        <InviteForm />
      </Card>

      {invites.length > 0 && (
        <Card title="Pending invitations" icon="cal" tone="butter">
          <ul className="space-y-2">
            {invites.map((invite) => (
              <PendingInviteRow key={invite.id} id={invite.id} email={invite.email} relationship={invite.relationship}
                sentLabel={fmtDate(invite.sent_at)} daysLeft={daysLeftNow(invite.expires_at)}
                isExpired={statusNow(invite) === "expired"} />
            ))}
          </ul>
        </Card>
      )}

      <Card title="Join with a code" icon="heart" tone="lav">
        <p className="text-sm font-semibold leading-relaxed text-muted">
          Prefer a code? Someone with an account can enter this on the welcome screen to join {baby.name}&apos;s diary.
        </p>
        <span className="inline-block rounded-full border-2 border-dashed border-[#e9c77a] bg-butter px-3 py-1.5 text-sm font-bold text-[#6b4a00]">
          {baby.invite_code}
        </span>
      </Card>
    </>
  );
}
