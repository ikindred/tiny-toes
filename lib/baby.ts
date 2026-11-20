import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { dateInZone, formatAge } from "@/lib/age";

export type Baby = { id: string; name: string; birth_date: string; invite_code: string; avatar_path: string | null; created_by: string };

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

/** The signed-in user as far as the app needs: id and email, read from the verified JWT claims. */
export type SessionUser = { id: string; email: string | undefined };

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Who is signed in. getClaims() verifies the JWT locally against cached signing keys, so it costs no round trip
 * to Supabase Auth (getUser() always did). A session revoked elsewhere is therefore honored when the token
 * expires rather than instantly. If the project still signs tokens with a shared secret, supabase-js falls
 * back to asking the Auth server, which is the old behavior.
 */
async function readUser(supabase: Supabase): Promise<SessionUser | null> {
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims?.sub) return null;
  const email = (claims as { email?: unknown }).email;
  return { id: claims.sub, email: typeof email === "string" ? email : undefined };
}

/** The user's baby, one round trip (the join returns the baby itself). */
async function readBaby(supabase: Supabase, userId: string): Promise<Baby | null> {
  const { data } = await supabase
    .from("baby_members")
    .select("babies(id,name,birth_date,invite_code,avatar_path,created_by)")
    .eq("user_id", userId)
    .limit(1);
  return (data?.[0] as unknown as { babies: Baby } | undefined)?.babies ?? null;
}

async function resolveContext() {
  const supabase = await createClient();
  const user = await readUser(supabase);
  const baby = user ? await readBaby(supabase, user.id) : null;
  return { supabase, user, baby };
}

type Context = Awaited<ReturnType<typeof resolveContext>>;

function unwrap({ supabase, user, baby }: Context) {
  if (!user) redirect("/login");
  if (!baby) redirect("/onboarding");
  return { supabase, user, baby };
}

// One resolution per request, shared by the layout, the page and every card on it, however many ask.
const getContext = cache(resolveContext);

/** For pages and components: signed-in user and baby, memoized for the whole request. */
export async function requireBaby() {
  return unwrap(await getContext());
}

/**
 * For server actions: always resolved fresh and never memoized. An action changes data and then the page
 * re-renders in the same request, so a cached baby row from before the change would be stale.
 */
export async function requireBabyFresh() {
  return unwrap(await resolveContext());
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
