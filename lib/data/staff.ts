import { createClient } from "@/lib/supabase/server";
import type { AuthenticatedUserContext } from "@/lib/auth/rbac";
import { getTasks } from "@/lib/data/tasks";
import { getMyEvaluation } from "@/lib/data/evaluation";
import type { StaffHomeData } from "@/components/dashboard/staff-home";

/** Home of a staff member: his tasks (RLS: only the ones he is assigned to), evaluation status, news. */
export async function getStaffHomeData(ctx: AuthenticatedUserContext): Promise<StaffHomeData> {
  const supabase = await createClient();
  const [tasks, evaluation, announcements] = await Promise.all([
    getTasks({ assigneeId: ctx.profile.id }),
    getMyEvaluation(ctx.profile.id, { withTrend: false }),
    supabase
      .from("announcements")
      .select("id, title, content, priority, published_at, is_pinned")
      .order("is_pinned", { ascending: false })
      .order("published_at", { ascending: false })
      .limit(3),
  ]);
  return { tasks, evaluation, announcements: announcements.data || [] };
}
