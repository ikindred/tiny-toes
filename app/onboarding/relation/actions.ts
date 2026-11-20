"use server";
import { redirect } from "next/navigation";
import { requireBabyFresh as requireBaby } from "@/lib/baby";
import { runAction, type ActionResult } from "@/lib/action-result";
import { normalizeRelationship } from "@/lib/relationship";

const MAX_NAME = 60;

/** Saves the signed-in person's own name and relationship on the onboarding step, then goes to Today. */
export async function saveMyRelation(f: FormData): Promise<ActionResult> {
  return runAction(async () => {
    const { supabase, user, baby } = await requireBaby();
    const name = String(f.get("display_name") ?? "").trim();
    if (!name) throw new Error("Enter your name.");
    if (name.length > MAX_NAME) throw new Error(`Keep your name to ${MAX_NAME} characters or fewer.`);
    const value = normalizeRelationship(String(f.get("relationship") ?? ""), String(f.get("relationship_label") ?? ""));

    const { data, error } = await supabase.from("baby_members")
      .update({ display_name: name, relationship: value.relationship, relationship_label: value.label })
      .eq("baby_id", baby.id).eq("user_id", user.id).select("user_id");
    if (error) throw new Error("Couldn't save. Please try again.");
    if (!data?.length) throw new Error("Couldn't save: you aren't part of this family yet.");
    redirect("/");
  });
}
