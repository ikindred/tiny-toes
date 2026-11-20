import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { createClient } from "@/lib/supabase/server";
import { invitePath, isInviteToken } from "@/lib/safe-next";
import { maskEmail } from "@/lib/invite-shared";
import { APP_NAME } from "@/lib/brand";
import Logo from "@/components/Logo";
import { Card, btnCls, ghostBtn } from "@/components/ui";
import SignOutButton from "@/components/SignOutButton";
import AcceptForm from "./AcceptForm";
import { relationshipText } from "@/lib/relationship";

interface InvitePreview {
  status: "pending" | "invalid";
  already_member: boolean;
  baby_name?: string;
  inviter_name?: string;
  relationship?: string;
  relationship_label?: string;
  email?: string;
}

function parsePreview(data: unknown): InvitePreview | null {
  if (typeof data !== "object" || data === null) return null;
  const row = data as Record<string, unknown>;
  if (row.status !== "pending" && row.status !== "invalid") return null;
  return {
    status: row.status,
    already_member: row.already_member === true,
    baby_name: typeof row.baby_name === "string" ? row.baby_name : undefined,
    inviter_name: typeof row.inviter_name === "string" ? row.inviter_name : undefined,
    relationship: typeof row.relationship === "string" ? row.relationship : undefined,
    relationship_label: typeof row.relationship_label === "string" ? row.relationship_label : undefined,
    email: typeof row.email === "string" ? row.email : undefined,
  };
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-6 p-6">
      <div className="flex flex-col items-center gap-2 text-center">
        <Logo size={72} />
        <p className="font-display text-2xl font-semibold text-berry-ink">{APP_NAME}</p>
      </div>
      {children}
    </main>
  );
}

/** One generic page for unknown, expired, revoked and already-used links: it never says which. */
function InvalidInvite() {
  return (
    <Shell>
      <Card title="This invitation isn't available" icon="alert" tone="butter">
        <p className="text-sm font-semibold leading-relaxed text-muted">
          The link may have expired or already been used. Ask for a new invitation, or open the app if you already have an account.
        </p>
        <Link href="/" className={`${btnCls} inline-flex items-center`}>Go to {APP_NAME}</Link>
      </Card>
    </Shell>
  );
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isInviteToken(token)) return <InvalidInvite />;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_invite_preview", { raw_token: token });
  const preview = error ? null : parsePreview(data);
  if (!preview) return <InvalidInvite />;
  if (preview.already_member) redirect("/");
  if (preview.status !== "pending") return <InvalidInvite />;

  const babyName = preview.baby_name ?? "the baby";
  const summary = `${preview.inviter_name ?? "A parent"} invited you to join ${babyName}'s diary as ${relationshipText(preview.relationship, preview.relationship_label)}.`;
  const invitedEmail = preview.email ?? "";

  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    const next = encodeURIComponent(invitePath(token));
    const email = encodeURIComponent(invitedEmail);
    return (
      <Shell>
        <Card title={`Join ${babyName}'s diary`} icon="heart" tone="blush">
          <p className="text-sm font-semibold leading-relaxed">{summary}</p>
          <p className="text-[13px] font-semibold text-muted">Use the email address this invitation was sent to ({maskEmail(invitedEmail)}).</p>
          <div className="flex flex-col gap-2">
            <Link href={`/login?mode=signup&email=${email}&next=${next}`} className={`${btnCls} inline-flex items-center justify-center`}>Create account</Link>
            <Link href={`/login?email=${email}&next=${next}`} className={`${ghostBtn} justify-center`}>Sign in</Link>
          </div>
        </Card>
      </Shell>
    );
  }

  const isMatch = (user.email ?? "").toLowerCase() === invitedEmail.toLowerCase();
  if (!isMatch) {
    return (
      <Shell>
        <Card title="Wrong account" icon="alert" tone="butter">
          <p className="text-sm font-semibold leading-relaxed">
            This invite was sent to {maskEmail(invitedEmail)}. You&apos;re signed in as {user.email}. Sign out to continue.
          </p>
          <SignOutButton next={invitePath(token)} />
        </Card>
      </Shell>
    );
  }

  // Prefill the display name if she already has one on another membership.
  const { data: existing } = await supabase.from("baby_members").select("display_name")
    .eq("user_id", user.id).not("display_name", "is", null).limit(1);
  const defaultName = existing?.[0]?.display_name ?? "";

  return (
    <Shell>
      <Card title={`Join ${babyName}'s diary`} icon="heart" tone="blush">
        <p className="text-sm font-semibold leading-relaxed">{summary}</p>
        <AcceptForm token={token} babyName={babyName} defaultName={defaultName}
          invitedRelationship={preview.relationship} invitedLabel={preview.relationship_label} />
      </Card>
    </Shell>
  );
}
