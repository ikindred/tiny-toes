import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/safe-next";

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    }
  );
  // getClaims verifies the JWT locally (and refreshes it when due): no network call to Supabase Auth per request.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims ?? null;
  const path = request.nextUrl.pathname;
  // Invite links must open while signed out: the invitee signs up or signs in from that page.
  // /api/cron/ is called by pg_cron with no session; the route itself requires the bearer CRON_SECRET.
  // /dev/ is the layout-overflow harness (fixtures only); it exists in development and 404s in production.
  const isDevHarness = process.env.NODE_ENV !== "production" && path.startsWith("/dev/");
  const isPublic = isDevHarness || path.startsWith("/login") || path.startsWith("/auth") || path.startsWith("/invite/") || path.startsWith("/api/cron/");
  if (!user && !isPublic) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (user && path === "/login") {
    const next = safeNextPath(request.nextUrl.searchParams.get("next"));
    return NextResponse.redirect(new URL(next ?? "/", request.url));
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|icon.*|.*\\.(?:svg|png|jpg|jpeg|webp|ico)$).*)"],
};
