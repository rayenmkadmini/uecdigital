import { NextResponse, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { getCurrentProfile } from "@/lib/auth/rbac";
import { buildAuthUrl, isDriveConfigured } from "@/lib/google/drive";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ctx = await getCurrentProfile();
  if (!ctx) return NextResponse.redirect(new URL("/login", request.url));
  if (!isDriveConfigured()) {
    return NextResponse.redirect(new URL("/dashboard/settings?drive=not_configured", request.url));
  }
  const state = randomBytes(24).toString("hex");
  const res = NextResponse.redirect(buildAuthUrl(state, request.nextUrl.origin));
  res.cookies.set("uec_drive_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/google",
    maxAge: 600,
  });
  return res;
}
