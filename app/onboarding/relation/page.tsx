import { requireBaby } from "@/lib/baby";
import { Card } from "@/components/ui";
import Logo from "@/components/Logo";
import RelationForm from "@/components/RelationForm";

/** Step two of onboarding (after creating a baby or joining with a code): how you are related, and your name. */
export default async function Relation() {
  const { supabase, user, baby } = await requireBaby();
  const { data } = await supabase.from("baby_members").select("display_name,relationship,relationship_label")
    .eq("baby_id", baby.id).eq("user_id", user.id).maybeSingle();

  return (
    <main className="mx-auto max-w-md space-y-4 p-6">
      <div className="flex items-center gap-3">
        <Logo size={56} alt="Tiny Toes" />
        <h1 className="font-display text-3xl font-semibold">Almost there!</h1>
      </div>
      <Card title={`About you and ${baby.name}`} icon="family" tone="blush">
        <RelationForm babyName={baby.name} existing={data} />
      </Card>
    </main>
  );
}
