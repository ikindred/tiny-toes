"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next";
import type { ActionResult } from "@/lib/action-result";

export async function authenticate(f: FormData): Promise<ActionResult> {
  const email = String(f.get("email") || ""), password = String(f.get("password") || "");
  const mode = String(f.get("mode") || "signin");
  const supabase = await createClient();
  if (mode === "signup") {
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) return { error: error.message };
    if (!data.session) return { error: "Check your email to confirm your account, then sign in." };
  } else {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return { error: error.message };
  }
  // Only "/" or an invite link is allowed, so a crafted `next` can't redirect off-site.
  redirect(safeNextPath(String(f.get("next") ?? "")) ?? "/");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
