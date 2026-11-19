import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dateInZone, formatAge } from "@/lib/age";

export type Baby = { id: string; name: string; birth_date: string; invite_code: string; avatar_path: string | null };

export const TZ = process.env.APP_TZ || "Asia/Manila";
/** UTC offset matching TZ (Asia/Manila is UTC+8, no DST); used to read local input as an instant. */
export const TZ_OFFSET = process.env.APP_TZ_OFFSET || "+08:00";

/** YYYY-MM-DD in the app timezone */
export function todayStr(d = new Date()) {
  return dateInZone(d, TZ);
}
export function nowHHMM(d = new Date()) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(d);
}

/** Start of today (in TZ) as a UTC ISO string. */
export function startOfTodayIso(): string {
  return new Date(`${todayStr()}T00:00:00${TZ_OFFSET}`).toISOString();
}

/** "4:20 PM", or "Mon 4:20 PM" when the instant is not today (in TZ). */
export function fmtLogTime(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString("en-PH", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
  if (todayStr(d) === todayStr()) return time;
  return `${d.toLocaleDateString("en-PH", { timeZone: TZ, weekday: "short" })} ${time}`;
}

/** Value for <input type="datetime-local"> showing the instant in TZ. */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  return `${todayStr(d)}T${nowHHMM(d)}`;
}

export async function requireBaby() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const { data } = await supabase
    .from("baby_members")
    .select("babies(id,name,birth_date,invite_code,avatar_path)")
    .eq("user_id", user.id)
    .limit(1);
  const baby = (data?.[0] as unknown as { babies: Baby } | undefined)?.babies;
  if (!baby) redirect("/onboarding");
  return { supabase, user, baby };
}

/** "12 days old", "1 month, 5 days old", "1 year, 2 months old" (calendar-based, in the app timezone). */
export function ageLabel(birth: string, today = todayStr()) {
  return formatAge(birth, today);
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
