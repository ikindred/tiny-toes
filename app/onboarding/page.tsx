import GuardedForm from "@/components/GuardedForm";
import SubmitButton from "@/components/SubmitButton";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { runAction, type ActionResult } from "@/lib/action-result";
import { inputCls, Card, Field } from "@/components/ui";
import Logo from "@/components/Logo";
import SignOutButton from "@/components/SignOutButton";
import ReloadOnRestore from "@/components/ReloadOnRestore";

async function createBaby(f: FormData): Promise<ActionResult> {
  "use server";
  return runAction(async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc("create_baby", {
      p_name: String(f.get("name")), p_birth: String(f.get("birth")), p_display: String(f.get("me") || "Parent"),
    });
    if (error) throw new Error(error.message);
    redirect("/");
  });
}
async function joinBaby(f: FormData): Promise<ActionResult> {
  "use server";
  return runAction(async () => {
    const supabase = await createClient();
    const { error } = await supabase.rpc("join_baby", { p_code: String(f.get("code")), p_display: String(f.get("me") || "Parent") });
    if (error) throw new Error(error.message);
    redirect("/");
  });
}

export default async function Onboarding() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  return (
    <main className="mx-auto max-w-md space-y-4 p-6">
      <ReloadOnRestore />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Logo size={56} alt="Tiny Toes" />
          <h1 className="font-display text-3xl font-semibold">Welcome!</h1>
        </div>
        <SignOutButton />
      </div>
      {user.email && <p className="break-all text-xs font-semibold text-muted">Signed in as {user.email}</p>}
      <Card title="Create your baby's profile" icon="heart" tone="blush">
        <GuardedForm action={createBaby} className="space-y-3">
          <Field label="Baby's name"><input name="name" required className={inputCls} /></Field>
          <Field label="Birth date"><input name="birth" type="date" required className={inputCls} /></Field>
          <Field label="Your name (shown on entries)"><input name="me" className={inputCls} placeholder="Mama / Papa" /></Field>
          <SubmitButton>Create</SubmitButton>
        </GuardedForm>
      </Card>
      <Card title="Or join with an invite code" icon="plus" tone="mint">
        <GuardedForm action={joinBaby} className="space-y-3">
          <Field label="Invite code"><input name="code" required className={inputCls} /></Field>
          <Field label="Your name"><input name="me" className={inputCls} /></Field>
          <SubmitButton>Join</SubmitButton>
        </GuardedForm>
      </Card>
      <p className="px-1 text-center text-sm font-semibold text-muted">Got an invite link? Open it from your email.</p>
    </main>
  );
}
