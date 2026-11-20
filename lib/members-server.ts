// Who is in the family, for "logged by" on the milk timeline. Null when there is only one member, so nothing is named.
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;

export async function fetchMemberNames(supabase: Supabase, babyId: string): Promise<Record<string, string> | null> {
  const { data } = await supabase.from("baby_members").select("user_id,display_name").eq("baby_id", babyId);
  if (!data || data.length < 2) return null;
  return Object.fromEntries(data.map((m) => [m.user_id as string, (m.display_name as string | null)?.trim() || "Parent"]));
}
