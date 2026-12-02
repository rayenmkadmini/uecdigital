import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getCurrentProfile } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { encryptToken, exchangeCode, fetchGoogleEmail, isDriveConfigured } from "@/lib/google/drive";

export const dynamic = "force-dynamic";

function sameState(a: string | undefined, b: string | null): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

export async function GET(request: NextRequest) {
  const back = (status: string) => {
    const res = NextResponse.redirect(new URL(`/dashboard/settings?drive=${status}`, request.url));
    res.cookies.delete({ name: "uec_drive_state", path: "/api/google" });
    return res;
  };
  const ctx = await getCurrentProfile();
  if (!ctx) return NextResponse.redirect(new URL("/login", request.url));
  if (!isDriveConfigured()) return back("not_configured");

  const params = request.nextUrl.searchParams;
  if (params.get("error")) return back("denied");
  if (!sameState(request.cookies.get("uec_drive_state")?.value, params.get("state"))) return back("invalid_state");
  const code = params.get("code");
  if (!code) return back("error");

  try {
    const tokens = await exchangeCode(code, request.nextUrl.origin);
    if (!tokens.refresh_token) return back("no_refresh_token");
    const email = await fetchGoogleEmail(tokens.access_token);
    const supabase = await createClient();
    const { error } = await supabase.from("google_drive_connections").upsert(
      {
        user_id: ctx.user.id,
        google_email: email,
        encrypted_refresh_token: encryptToken(tokens.refresh_token),
        encrypted_access_token: encryptToken(tokens.access_token),
        access_token_expires_at: new Date(Date.now() + tokens.expires_in * 1000).toISOString(),
        scope: tokens.scope ?? null,
      },
      { onConflict: "user_id" }
    );
    if (error) throw error;
    return back("connected");
  } catch (err) {
    console.error("Google Drive callback:", err instanceof Error ? err.message : err);
    return back("error");
  }
}
