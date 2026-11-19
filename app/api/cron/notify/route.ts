import { isCronAuthorized } from "@/lib/notifications/cron-auth";
import { runNotifications } from "@/lib/notifications/dispatch";
import { createNotifyDeps } from "@/lib/notifications/deps";

export const dynamic = "force-dynamic";

const UNAUTHORIZED = () => new Response("Unauthorized", { status: 401 });

/**
 * Sends the notifications that are due. Called every ~5 minutes by Supabase pg_cron (see the migration and
 * README). Requires `Authorization: Bearer <CRON_SECRET>`; `?dry=1` reports what would be sent without
 * sending or logging anything.
 */
async function handle(request: Request): Promise<Response> {
  if (!isCronAuthorized(request.headers.get("authorization"), process.env.CRON_SECRET)) return UNAUTHORIZED();

  const url = new URL(request.url);
  const isDry = url.searchParams.get("dry") === "1";
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL?.trim() || url.origin).replace(/\/+$/, "");

  try {
    const report = await runNotifications({ now: new Date(), dry: isDry, deps: createNotifyDeps(appUrl) });
    return Response.json(report);
  } catch (error) {
    // Details stay in the server log; the caller only learns that the run failed.
    console.error("notify run failed:", error instanceof Error ? error.message : "unknown error");
    return Response.json({ error: "Notification run failed." }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
