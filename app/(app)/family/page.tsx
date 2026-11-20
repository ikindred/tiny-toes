import { requireBaby } from "@/lib/baby";
import { Card, fmtDate } from "@/components/ui";
import InviteForm from "@/components/InviteForm";
import PendingInviteRow from "@/components/PendingInviteRow";
import MemberRow from "@/components/MemberSheet";
import CopyButton from "@/components/CopyButton";
import { daysLeftNow, statusNow } from "@/lib/invite-shared";
import { canEditMember, removeDecision } from "@/lib/family";
import { relationshipText } from "@/lib/relationship";

export default async function Family() {
  const { supabase, user, baby } = await requireBaby();
  const [membersRes, invitesRes] = await Promise.all([
    supabase.from("baby_members").select("user_id,display_name,relationship,relationship_label,created_at")
      .eq("baby_id", baby.id).order("created_at"),
    // Explicit columns: members can't read token_hash.
    supabase.from("invitations").select("id,email,relationship,relationship_label,created_at,sent_at,expires_at,accepted_at,revoked_at")
      .eq("baby_id", baby.id).is("accepted_at", null).is("revoked_at", null).order("created_at", { ascending: false }),
  ]);
  const members = membersRes.data ?? [];
  const invites = invitesRes.data ?? [];

  return (
    <>
      {/* Two columns from md up: Family then Join with a code on the left, Invite a parent on the right, so neither
          column leaves a gap. One column on phones. */}
      <div className="space-y-3.5">
        <Card title="Family" icon="family" tone="mint">
          <ul className="space-y-2">
            {members.map((m) => {
              const rule = { actorId: user.id, ownerId: baby.created_by, targetId: m.user_id };
              const view = { userId: m.user_id, displayName: m.display_name, relationship: m.relationship, relationshipLabel: m.relationship_label };
              if (!canEditMember(rule)) {
                return (
                  <li key={m.user_id} className="rounded-[20px] bg-[#fff9f5] p-3">
                    <p className="truncate text-sm font-extrabold">{m.display_name || "Parent"}</p>
                    <p className="text-[13px] font-semibold text-muted">{relationshipText(m.relationship, m.relationship_label)}</p>
                  </li>
                );
              }
              return (
                <MemberRow key={m.user_id} member={view} isYou={m.user_id === user.id}
                  canRemove={m.user_id !== user.id && removeDecision({ ...rule, memberCount: members.length }).ok} />
              );
            })}
          </ul>
          {invites.length > 0 && (
            <div className="space-y-2 border-t-2 border-dashed border-edge pt-3">
              <h3 className="text-xs font-bold text-muted">Pending invitations</h3>
              <ul className="space-y-2">
                {invites.map((invite) => (
                  <PendingInviteRow key={invite.id} id={invite.id} email={invite.email}
                    relationship={relationshipText(invite.relationship, invite.relationship_label)}
                    sentLabel={fmtDate(invite.sent_at)} daysLeft={daysLeftNow(invite.expires_at)}
                    isExpired={statusNow(invite) === "expired"} />
                ))}
              </ul>
            </div>
          )}
        </Card>

        <Card title="Join with a code" icon="heart" tone="lav">
          <p className="text-sm font-semibold leading-relaxed text-muted">
            Prefer a code? Someone with an account can enter this on the welcome screen to join {baby.name}&apos;s diary.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border-2 border-dashed border-[#e9c77a] bg-butter px-3 py-1.5 text-sm font-bold text-[#6b4a00]">
              {baby.invite_code}
            </span>
            <CopyButton text={baby.invite_code} label="Copy code" ariaLabel="Copy invite code" />
          </div>
        </Card>
      </div>

      <Card title="Invite a parent" icon="plus" tone="blush">
        <p className="text-sm font-semibold leading-relaxed text-muted">
          They&apos;ll get an email with a link to create an account (or sign in) and join {baby.name}&apos;s diary.
        </p>
        <InviteForm />
      </Card>
    </>
  );
}
