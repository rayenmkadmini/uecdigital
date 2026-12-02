import { NextResponse, type NextRequest } from "next/server";
import { getCurrentProfile } from "@/lib/auth/rbac";
import { createClient } from "@/lib/supabase/server";
import { decryptToken, revokeToken } from "@/lib/google/drive";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const ctx = await getCurrentProfile();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const supabase = await createClient();
  const { data } = await supabase
    .from("google_drive_connections")
    .select("encrypted_refresh_token")
    .eq("user_id", ctx.user.id)
    .maybeSingle();
  if (data?.encrypted_refresh_token) {
    try {
      await revokeToken(decryptToken(data.encrypted_refresh_token));
    } catch {
      /* already revoked or key rotated */
    }
  }
  await supabase.from("google_drive_connections").delete().eq("user_id", ctx.user.id);
  return NextResponse.json({ ok: true });
}
