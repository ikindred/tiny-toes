import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/safe-next";

export async function POST(req: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  // Signing out from an invite page returns there (now signed out); anything else goes to /login.
  const form = await req.formData().catch(() => null);
  const rawNext = form?.get("next");
  const next = safeNextPath(typeof rawNext === "string" ? rawNext : null);
  return NextResponse.redirect(new URL(next && next !== "/" ? next : "/login", req.url), { status: 303 });
}
