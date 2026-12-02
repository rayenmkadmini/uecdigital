import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

export const dynamic = "force-dynamic";

/**
 * Scheduled deadline scan (Vercel Cron or any external scheduler).
 * Requires CRON_SECRET (sent as "Authorization: Bearer <secret>") and SUPABASE_SERVICE_ROLE_KEY.
 * Alternative without secrets: enable pg_cron in Supabase (the migration schedules it hourly).
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!secret || !serviceKey || !url) {
    return NextResponse.json({ error: "Cron non configuré (CRON_SECRET / SUPABASE_SERVICE_ROLE_KEY)." }, { status: 501 });
  }
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  if (given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  }
  const supabase = createClient<Database>(url, serviceKey, { auth: { persistSession: false } });
  const { data, error } = await supabase.rpc("run_deadline_scan", { p_force: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, notifications: data });
}
