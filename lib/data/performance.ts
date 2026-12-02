import { createClient } from "@/lib/supabase/server";

export interface MemberPerformance {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  job_title: string | null;
  role: string;
  department_id: string | null;
  department_name: string | null;
  department_color: string | null;
  tasks_assigned: number;
  tasks_completed: number;
  completed_points: number;
  on_time_completed: number;
  late_completed: number;
  overdue_open: number;
  active_tasks: number;
  completion_rate: number | null;
  on_time_rate: number | null;
  first_pass_rate: number | null;
  revisions: number;
  rejections: number;
  meetings_invited: number;
  meetings_attended: number;
  attendance_rate: number | null;
  projects_contributed: number;
  avg_quality: number | null;
  productivity_score: number | null;
  score: number | null;
}

const num = (v: unknown): number | null => (v === null || v === undefined ? null : Number(v));

export async function getTeamPerformance(start: string, end: string, departmentId?: string | null): Promise<MemberPerformance[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_team_performance", {
    p_start: start,
    p_end: end,
    p_department_id: departmentId ?? undefined,
  });
  if (error || !data) {
    console.error("get_team_performance:", error?.message);
    return [];
  }
  return data.map((r) => ({
    user_id: r.user_id ?? "",
    full_name: r.full_name ?? "",
    avatar_url: r.avatar_url,
    job_title: r.job_title,
    role: r.role ?? "MEMBER",
    department_id: r.department_id,
    department_name: r.department_name,
    department_color: r.department_color,
    tasks_assigned: r.tasks_assigned ?? 0,
    tasks_completed: r.tasks_completed ?? 0,
    completed_points: Number(r.completed_points ?? 0),
    on_time_completed: r.on_time_completed ?? 0,
    late_completed: r.late_completed ?? 0,
    overdue_open: r.overdue_open ?? 0,
    active_tasks: r.active_tasks ?? 0,
    completion_rate: num(r.completion_rate),
    on_time_rate: num(r.on_time_rate),
    first_pass_rate: num(r.first_pass_rate),
    revisions: r.revisions ?? 0,
    rejections: r.rejections ?? 0,
    meetings_invited: r.meetings_invited ?? 0,
    meetings_attended: r.meetings_attended ?? 0,
    attendance_rate: num(r.attendance_rate),
    projects_contributed: r.projects_contributed ?? 0,
    avg_quality: num(r.avg_quality),
    productivity_score: num(r.productivity_score),
    score: num(r.score),
  }));
}

export interface TrendPoint {
  week_start: string;
  completed: number;
  points: number;
  on_time: number;
  late: number;
  created: number;
}

export async function getPerformanceTrend(weeks = 8, departmentId?: string | null, userId?: string | null): Promise<TrendPoint[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_performance_trend", {
    p_weeks: weeks,
    p_department_id: departmentId ?? undefined,
    p_user_id: userId ?? undefined,
  });
  if (error || !data) return [];
  return data.map((r) => ({
    week_start: r.week_start ?? "",
    completed: r.completed ?? 0,
    points: Number(r.points ?? 0),
    on_time: r.on_time ?? 0,
    late: r.late ?? 0,
    created: r.created ?? 0,
  }));
}

export interface DepartmentOverview {
  department_id: string;
  name: string;
  code: string;
  color: string;
  icon: string;
  coordinator_id: string | null;
  coordinator_name: string | null;
  members_count: number;
  total_tasks: number;
  active_tasks: number;
  completed_tasks: number;
  overdue_tasks: number;
  pending_validation: number;
  completed_30d: number;
  points_30d: number;
  on_time_rate_30d: number | null;
  progress: number;
}

export async function getDepartmentOverview(): Promise<DepartmentOverview[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_department_overview");
  if (error || !data) return [];
  return data.map((r) => ({
    department_id: r.department_id ?? "",
    name: r.name ?? "",
    code: r.code ?? "",
    color: r.color ?? "#64748B",
    icon: r.icon ?? "folder",
    coordinator_id: r.coordinator_id,
    coordinator_name: r.coordinator_name,
    members_count: r.members_count ?? 0,
    total_tasks: r.total_tasks ?? 0,
    active_tasks: r.active_tasks ?? 0,
    completed_tasks: r.completed_tasks ?? 0,
    overdue_tasks: r.overdue_tasks ?? 0,
    pending_validation: r.pending_validation ?? 0,
    completed_30d: r.completed_30d ?? 0,
    points_30d: Number(r.points_30d ?? 0),
    on_time_rate_30d: num(r.on_time_rate_30d),
    progress: Number(r.progress ?? 0),
  }));
}

export interface WorkloadItem {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  job_title: string | null;
  department_id: string | null;
  department_name: string | null;
  skills: string[];
  capacity_hours: number;
  active_tasks: number;
  active_points: number;
  remaining_hours: number;
  due_next_7d: number;
  overdue: number;
  load_ratio: number;
  load_level: "AVAILABLE" | "BALANCED" | "HIGH" | "OVERLOADED";
}

export async function getWorkload(departmentId?: string | null): Promise<WorkloadItem[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_workload", { p_department_id: departmentId ?? undefined });
  if (error || !data) return [];
  return data.map((r) => ({
    user_id: r.user_id ?? "",
    full_name: r.full_name ?? "",
    avatar_url: r.avatar_url,
    job_title: r.job_title,
    department_id: r.department_id,
    department_name: r.department_name,
    skills: r.skills ?? [],
    capacity_hours: r.capacity_hours ?? 35,
    active_tasks: r.active_tasks ?? 0,
    active_points: Number(r.active_points ?? 0),
    remaining_hours: Number(r.remaining_hours ?? 0),
    due_next_7d: r.due_next_7d ?? 0,
    overdue: r.overdue ?? 0,
    load_ratio: Number(r.load_ratio ?? 0),
    load_level: (r.load_level as WorkloadItem["load_level"]) ?? "AVAILABLE",
  }));
}

export interface AtRiskTask {
  task_id: string;
  title: string;
  department_id: string | null;
  status: string;
  priority: string;
  deadline: string | null;
  progress: number;
  risk_level: "CRITICAL" | "HIGH" | "MEDIUM";
  reason: string;
}

export async function getAtRiskTasks(limit = 12): Promise<AtRiskTask[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_at_risk_tasks", { p_limit: limit });
  if (error || !data) return [];
  return data.map((r) => ({
    task_id: r.task_id ?? "",
    title: r.title ?? "",
    department_id: r.department_id,
    status: r.status ?? "",
    priority: r.priority ?? "MEDIUM",
    deadline: r.deadline,
    progress: r.progress ?? 0,
    risk_level: (r.risk_level as AtRiskTask["risk_level"]) ?? "MEDIUM",
    reason: r.reason ?? "",
  }));
}

export interface EvaluationItem {
  id: string;
  user_id: string;
  user_name: string;
  evaluator_name: string | null;
  period_type: "WEEKLY" | "MONTHLY";
  period_start: string;
  period_end: string;
  quality_score: number;
  collaboration_score: number | null;
  autonomy_score: number | null;
  objective_score: number | null;
  final_score: number | null;
  strengths: string | null;
  improvements: string | null;
  comment: string | null;
  created_at: string;
}

export async function getEvaluations(options: { userId?: string; departmentId?: string; limit?: number } = {}): Promise<EvaluationItem[]> {
  const supabase = await createClient();
  let q = supabase
    .from("evaluations")
    .select(
      "id, user_id, period_type, period_start, period_end, quality_score, collaboration_score, autonomy_score, objective_score, final_score, strengths, improvements, comment, created_at, person:profiles!evaluations_user_id_fkey(full_name), evaluator:profiles!evaluations_evaluator_id_fkey(full_name)"
    )
    .order("period_start", { ascending: false })
    .limit(options.limit ?? 50);
  if (options.userId) q = q.eq("user_id", options.userId);
  if (options.departmentId) q = q.eq("department_id", options.departmentId);
  const { data } = await q;
  type Raw = Omit<EvaluationItem, "user_name" | "evaluator_name"> & {
    person: { full_name: string } | null;
    evaluator: { full_name: string } | null;
  };
  return ((data as unknown as Raw[]) || []).map(({ person, evaluator, ...e }) => ({
    ...e,
    objective_score: num(e.objective_score),
    final_score: num(e.final_score),
    user_name: person?.full_name ?? "—",
    evaluator_name: evaluator?.full_name ?? null,
  }));
}
