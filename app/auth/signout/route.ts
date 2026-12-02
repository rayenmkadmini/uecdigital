import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const REASONS = new Set(["account_inactive"]);

/**
 * Server-side sign-out. Used when a session exists but the account cannot use the
 * application (deactivated or without profile): clearing the session avoids the
 * /login <-> /dashboard redirect loop and lets the login page explain why.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const reason = request.nextUrl.searchParams.get("reason");
  const url = new URL("/login", request.url);
  if (reason && REASONS.has(reason)) url.searchParams.set("error", reason);
  return NextResponse.redirect(url);
}
