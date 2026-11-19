import "server-only";
import { createClient } from "@supabase/supabase-js";

/**
 * Service-role client. It bypasses RLS, so it is for server code that has already authorized the caller
 * (the cron route behind its bearer secret, the test-email throttle). The key never leaves the server:
 * it is not NEXT_PUBLIC_, and nothing here logs it.
 */
export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error("Server is not configured for notifications.");
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
