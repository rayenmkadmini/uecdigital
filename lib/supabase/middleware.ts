import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/types/database";
import { getPublicEnv, hasPublicEnv } from "@/lib/env";

function toMaintenance(request: NextRequest, reason: "config" | "unreachable") {
  const url = request.nextUrl.clone();
  url.pathname = "/maintenance";
  url.search = `?reason=${reason}`;
  return NextResponse.redirect(url);
}

/** Network / server failure talking to Supabase Auth (project paused, outage…). */
function isUnreachable(error: { name?: string; status?: number } | null | undefined): boolean {
  if (!error) return false;
  if (error.name === "AuthRetryableFetchError") return true;
  return typeof error.status === "number" && (error.status === 0 || error.status >= 500);
}

export async function updateSession(request: NextRequest) {
  const path = request.nextUrl.pathname;

  // The maintenance page must always render, whatever the state of the backend.
  if (path.startsWith("/maintenance")) return NextResponse.next({ request });

  const isAuthRoute =
    path.startsWith("/login") ||
    path.startsWith("/forgot-password") ||
    path.startsWith("/reset-password") ||
    path.startsWith("/auth/callback");
  const isDashboardRoute = path.startsWith("/dashboard");

  // Missing Supabase configuration: explain it instead of failing every request (500).
  if (!hasPublicEnv()) {
    console.error("[UEC] NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY manquantes dans l'environnement Vercel.");
    return toMaintenance(request, "config");
  }

  let supabaseResponse = NextResponse.next({
    request,
  });

  const { supabaseUrl, supabasePublishableKey } = getPublicEnv();

  const supabase = createServerClient<Database>(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({
          request,
        });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
      },
    },
  });

  // Server-side authentication check using verified Supabase JWT
  let user = null;
  try {
    const { data, error } = await supabase.auth.getUser();
    user = data.user;
    if (isUnreachable(error) && isDashboardRoute) return toMaintenance(request, "unreachable");
  } catch (err) {
    console.error("[UEC] Supabase Auth injoignable:", err instanceof Error ? err.message : err);
    if (isDashboardRoute) return toMaintenance(request, "unreachable");
  }

  // STRICT SECURITY RULE (CRIT-01 FIX):
  // Unauthenticated requests to /dashboard/* MUST ALWAYS be redirected to /login.
  // No client-side cookie or header is ever permitted to bypass authentication.
  if (!user && isDashboardRoute) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("redirect", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  // If already authenticated and on login routes, redirect to dashboard
  if (user && isAuthRoute && !path.startsWith("/auth/callback")) {
    const url = request.nextUrl.clone();
    url.pathname = "/dashboard";
    return NextResponse.redirect(url);
  }

  return supabaseResponse;
}
