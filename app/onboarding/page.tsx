import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { btnCls, inputCls, Card, Field } from "@/components/ui";
import { Avatar } from "@/components/icons";

async function createBaby(f: FormData) {
  "use server";
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_baby", {
    p_name: String(f.get("name")), p_birth: String(f.get("birth")), p_display: String(f.get("me") || "Parent"),
  });
  if (error) throw new Error(error.message);
  redirect("/");
}
async function joinBaby(f: FormData) {
  "use server";
  const supabase = await createClient();
  const { error } = await supabase.rpc("join_baby", { p_code: String(f.get("code")), p_display: String(f.get("me") || "Parent") });
  if (error) throw new Error(error.message);
  redirect("/");
}

export default function Onboarding() {
  return (
    <main className="mx-auto max-w-md space-y-4 p-6">
      <div className="flex items-center gap-3">
        <Avatar />
        <h1 className="font-display text-3xl font-semibold">Welcome!</h1>
      </div>
      <Card title="Create your baby's profile" icon="heart" tone="blush">
        <form action={createBaby} className="space-y-3">
          <Field label="Baby's name"><input name="name" required className={inputCls} /></Field>
          <Field label="Birth date"><input name="birth" type="date" required className={inputCls} /></Field>
          <Field label="Your name (shown on entries)"><input name="me" className={inputCls} placeholder="Mama / Papa" /></Field>
          <button className={btnCls}>Create</button>
        </form>
      </Card>
      <Card title="Or join with an invite code" icon="plus" tone="mint">
        <form action={joinBaby} className="space-y-3">
          <Field label="Invite code"><input name="code" required className={inputCls} /></Field>
          <Field label="Your name"><input name="me" className={inputCls} /></Field>
          <button className={btnCls}>Join</button>
        </form>
      </Card>
    </main>
  );
}
