import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type Baby = { id: string; name: string; birth_date: string; invite_code: string };

export const TZ = process.env.APP_TZ || "Asia/Manila";

/** YYYY-MM-DD in the app timezone */
export function todayStr(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
}
export function nowHHMM(d = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

export async function requireBaby() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase
    .from("baby_members")
    .select("babies(id,name,birth_date,invite_code)")
    .eq("user_id", user.id)
    .limit(1);
  const baby = (data?.[0] as unknown as { babies: Baby } | undefined)?.babies;
  if (!baby) redirect("/onboarding");
  return { supabase, user, baby };
}

export function ageLabel(birth: string, on = new Date()) {
  const b = new Date(birth + "T00:00:00");
  let months = (on.getFullYear() - b.getFullYear()) * 12 + (on.getMonth() - b.getMonth());
  if (on.getDate() < b.getDate()) months--;
  if (months < 1) {
    const days = Math.max(0, Math.floor((on.getTime() - b.getTime()) / 86400000));
    return days < 14 ? `${days} days old` : `${Math.floor(days / 7)} weeks old`;
  }
  const y = Math.floor(months / 12), m = months % 12;
  return y ? `${y}y ${m}m old` : `${m} month${m === 1 ? "" : "s"} old`;
}

export async function signUrls(
  supabase: Awaited<ReturnType<typeof createClient>>,
  paths: string[]
): Promise<Record<string, string>> {
  if (!paths.length) return {};
  const { data } = await supabase.storage.from("baby-media").createSignedUrls(paths, 3600);
  const out: Record<string, string> = {};
  data?.forEach((d) => { if (d.path && d.signedUrl) out[d.path] = d.signedUrl; });
  return out;
}
