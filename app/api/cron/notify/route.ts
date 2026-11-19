import { isCronAuthorized } from "@/lib/notifications/cron-auth";
import { runNotifications } from "@/lib/notifications/dispatch";
import { createNotifyDeps } from "@/lib/notifications/deps";

export const dynamic = "force-dynamic";

const UNAUTHORIZED = () => new Response("Unauthorized", { status: 401 });

/**
 * Sends the notifications that are due. Called every ~5 minutes by Supabase pg_cron (see the migration and
 * README). Requires `Authorization: Bearer <CRON_SECRET>`; `?dry=1` reports what would be sent without
 * sending or logging anything, and `&asOf=<ISO time>` (dry only) sets the clock for that report.
 */
async function handle(request: Request): Promise<Response> {
  if (!isCronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) return UNAUTHORIZED();

  const url = new URL(request.url);
  const isDry = url.searchParams.get("dry") === "1";
  // asOf pretends it is another moment so birthdays and milk can be tested without waiting. It only ever applies to
  // dry runs: a real run always uses the real clock, so a fake time can never send real emails.
  const asOfParam = isDry ? url.searchParams.get("asOf") : null;
  const asOf = asOfParam === null ? null : new Date(asOfParam);
  if (asOf !== null && Number.isNaN(asOf.getTime())) {
    return Response.json({ error: "asOf must be an ISO timestamp, e.g. 2026-12-19T00:05:00Z." }, { status: 400 });
  }
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL?.trim() || url.origin).replace(/\/+$/, "");

  try {
    const report = await runNotifications({ now: asOf ?? new Date(), dry: isDry, deps: createNotifyDeps(appUrl) });
    return Response.json(asOf ? { ...report, asOf: asOf.toISOString() } : report);
  } catch (error) {
    // Details stay in the server log; the caller only learns that the run failed.
    console.error("notify run failed:", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: "Notification run failed." }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
