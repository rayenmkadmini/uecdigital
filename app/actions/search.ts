"use server";

import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { assertActionProfile } from "@/lib/auth/rbac";
import { fail, ok, type ActionResponse } from "@/lib/action-utils";

export interface SearchResult {
  kind: "task" | "project" | "meeting" | "document" | "member" | "announcement";
  id: string;
  title: string;
  subtitle: string | null;
  url: string;
}

/** Global search across tasks, projects, meetings, documents, people and announcements (RLS-scoped). */
export async function globalSearchAction(query: string): Promise<ActionResponse<SearchResult[]>> {
  try {
    const q = z.string().trim().max(80).parse(query ?? "");
    if (q.length < 2) return ok("", []);
    await assertActionProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("global_search", { p_query: q, p_limit: 6 });
    if (error) throw error;
    return ok(
      "",
      (data || []).map((r) => ({
        kind: (r.kind ?? "task") as SearchResult["kind"],
        id: r.id ?? "",
        title: r.title ?? "",
        subtitle: r.subtitle,
        url: r.url ?? "/dashboard",
      }))
    );
  } catch (err) {
    return fail(err, "Recherche indisponible.");
  }
}
