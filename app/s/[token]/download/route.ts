import { NextResponse, type NextRequest } from "next/server";
import { createAnonClient } from "@/lib/supabase/anon";
import { DOCUMENTS_BUCKET } from "@/lib/documents-config";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{32,128}$/i.test(token)) {
    return NextResponse.redirect(new URL(`/s/${encodeURIComponent(token)}`, request.url));
  }
  const supabase = createAnonClient();
  const { data } = await supabase.rpc("open_share_link", { p_token: token, p_consume: true });
  const doc = data?.[0];
  if (!doc?.storage_path) return NextResponse.redirect(new URL(`/s/${token}`, request.url));

  const { data: signed, error } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .createSignedUrl(doc.storage_path, 60, { download: doc.file_name ?? true });
  if (error || !signed) return NextResponse.redirect(new URL(`/s/${token}`, request.url));
  const res = NextResponse.redirect(signed.signedUrl);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}
