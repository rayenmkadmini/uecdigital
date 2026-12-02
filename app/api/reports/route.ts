import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth/rbac";
import { buildReport, ReportAccessError, zipReport, type ReportScope } from "@/lib/reports/build";
import { periodRange } from "@/lib/labels";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const QuerySchema = z.object({
  scope: z.enum(["team", "department", "user", "meeting"]).default("team"),
  id: z.string().uuid().optional(),
  format: z.enum(["pdf", "zip"]).default("pdf"),
  period_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  period_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

/** PDF / ZIP exports: team, department, individual performance and meeting minutes. */
export async function GET(request: NextRequest) {
  const ctx = await getCurrentProfile();
  if (!ctx) return NextResponse.json({ error: "Authentification requise" }, { status: 401 });

  const parsed = QuerySchema.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) return NextResponse.json({ error: "Paramètres invalides" }, { status: 400 });
  const q = parsed.data;
  if ((q.scope === "department" || q.scope === "meeting") && !q.id) {
    return NextResponse.json({ error: "Identifiant requis" }, { status: 400 });
  }
  const month = periodRange("month");
  const start = q.period_start ?? month.start;
  const end = q.period_end ?? month.end;
  if (end < start) return NextResponse.json({ error: "Période invalide" }, { status: 400 });

  try {
    const report = await buildReport(ctx, { scope: q.scope as ReportScope, id: q.id ?? null, start, end });
    const body = q.format === "zip" ? zipReport(report) : report.pdf;
    const filename = `${report.name}.${q.format}`;
    return new NextResponse(Buffer.from(body), {
      headers: {
        "Content-Type": q.format === "zip" ? "application/zip" : "application/pdf",
        "Content-Disposition": `${q.format === "pdf" ? "inline" : "attachment"}; filename="${filename}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    if (err instanceof ReportAccessError) return NextResponse.json({ error: err.message }, { status: 403 });
    console.error("report:", err);
    return NextResponse.json({ error: "Génération du rapport impossible" }, { status: 500 });
  }
}
