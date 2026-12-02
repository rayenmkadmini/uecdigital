import { createClient } from "@/lib/supabase/server";
import { isExecutiveRole, type AuthenticatedUserContext } from "@/lib/auth/rbac";
import { getTasks, type TaskListItem } from "@/lib/data/tasks";
import { getMeetings, getPendingDecisions, type MeetingListItem, type PendingDecision } from "@/lib/data/meetings";
import {
  getAtRiskTasks,
  getDepartmentOverview,
  getPerformanceTrend,
  getWorkload,
  type AtRiskTask,
  type DepartmentOverview,
  type TrendPoint,
  type WorkloadItem,
} from "@/lib/data/performance";
import { ACTIVE_STATUSES, REVIEW_STATUSES, isOverdue } from "@/lib/labels";

export interface DashboardData {
  scope: "global" | "department" | "personal";
  kpis: {
    collaborators: number;
    activeTasks: number;
    completedTasks: number;
    completed30d: number;
    overdueTasks: number;
    pendingValidation: number;
    upcomingMeetings: number;
    upcomingDeadlines: number;
  };
  upcomingDeadlines: TaskListItem[];
  upcomingMeetings: MeetingListItem[];
  trend: TrendPoint[];
  departments: DepartmentOverview[];
  atRisk: AtRiskTask[];
  overloaded: WorkloadItem[];
  pendingDecisions: PendingDecision[];
  announcements: { id: string; title: string; content: string; priority: string; published_at: string; is_pinned: boolean }[];
}

export async function getDashboardData(ctx: AuthenticatedUserContext): Promise<DashboardData> {
  const supabase = await createClient();
  const executive = isExecutiveRole(ctx.profile.role);
  const leader = executive || ctx.managedDepartmentIds.length > 0;
  const now = new Date();
  const in7 = new Date(now.getTime() + 7 * 86_400_000);
  const ago30 = now.getTime() - 30 * 86_400_000;

  const [tasks, meetings, trend, departments, atRisk, workload, pendingDecisions, announcements, collaborators] = await Promise.all([
    getTasks(),
    getMeetings({ from: now.toISOString(), to: in7.toISOString(), userId: ctx.profile.id }),
    getPerformanceTrend(8, null, leader ? null : ctx.profile.id),
    getDepartmentOverview(),
    getAtRiskTasks(8),
    leader ? getWorkload() : Promise.resolve([] as WorkloadItem[]),
    getPendingDecisions(6),
    supabase
      .from("announcements")
      .select("id, title, content, priority, published_at, is_pinned")
      .order("is_pinned", { ascending: false })
      .order("published_at", { ascending: false })
      .limit(3),
    (async () => {
      if (executive) {
        const { count } = await supabase.from("profiles").select("id", { count: "exact", head: true }).eq("is_active", true);
        return count ?? 0;
      }
      const deptIds = ctx.departments.map((d) => d.id);
      if (!deptIds.length) return 1;
      const { data } = await supabase.from("department_members").select("user_id").in("department_id", deptIds);
      return new Set((data || []).map((r) => r.user_id)).size;
    })(),
  ]);

  const mine = leader ? tasks : tasks.filter((t) => t.assignees.some((a) => a.user_id === ctx.profile.id));
  const upcomingDeadlines = mine
    .filter((t) => t.deadline && ACTIVE_STATUSES.includes(t.status) && new Date(t.deadline) <= in7)
    .sort((a, b) => new Date(a.deadline as string).getTime() - new Date(b.deadline as string).getTime());

  return {
    scope: executive ? "global" : leader ? "department" : "personal",
    kpis: {
      collaborators,
      activeTasks: mine.filter((t) => ACTIVE_STATUSES.includes(t.status)).length,
      completedTasks: mine.filter((t) => t.status === "APPROVED" || t.status === "DONE").length,
      completed30d: mine.filter((t) => t.completed_at && new Date(t.completed_at).getTime() >= ago30).length,
      overdueTasks: mine.filter((t) => isOverdue(t.deadline, t.status)).length,
      pendingValidation: mine.filter((t) => REVIEW_STATUSES.includes(t.status)).length,
      upcomingMeetings: meetings.filter((m) => m.status !== "CANCELLED").length,
      upcomingDeadlines: upcomingDeadlines.length,
    },
    upcomingDeadlines: upcomingDeadlines.slice(0, 8),
    upcomingMeetings: meetings.filter((m) => m.status !== "CANCELLED").slice(0, 6),
    trend,
    departments,
    atRisk,
    overloaded: workload.filter((w) => w.load_level === "OVERLOADED" || w.load_level === "HIGH"),
    pendingDecisions,
    announcements: announcements.data || [],
  };
}
