import { createClient } from "@/lib/supabase/server";

export interface PersonLite {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  job_title: string | null;
  role: string;
  skills: string[];
  department_ids: string[];
  department_name: string | null;
  department_color: string | null;
}

export interface DepartmentLite {
  id: string;
  name: string;
  code: string;
  color: string;
  icon: string;
  coordinator_id: string | null;
}

export interface ProjectLite {
  id: string;
  title: string;
  code: string;
  department_id: string;
  status: string;
}

/** Active collaborators for pickers (assignees, participants, mentions). */
export async function getPeople(): Promise<PersonLite[]> {
  const supabase = await createClient();
  const [{ data: profiles }, { data: memberships }, { data: depts }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, email, avatar_url, job_title, role, skills")
      .eq("is_active", true)
      .order("full_name"),
    supabase.from("department_members").select("user_id, department_id, joined_at").order("joined_at"),
    supabase.from("departments").select("id, name, color, coordinator_id, is_active").eq("is_active", true),
  ]);

  const deptById = new Map((depts || []).map((d) => [d.id, d]));
  const deptsByUser = new Map<string, string[]>();
  for (const m of memberships || []) {
    if (!deptById.has(m.department_id)) continue;
    const list = deptsByUser.get(m.user_id) || [];
    if (!list.includes(m.department_id)) list.push(m.department_id);
    deptsByUser.set(m.user_id, list);
  }
  for (const d of depts || []) {
    if (!d.coordinator_id) continue;
    const list = deptsByUser.get(d.coordinator_id) || [];
    if (!list.includes(d.id)) list.unshift(d.id);
    deptsByUser.set(d.coordinator_id, list);
  }

  return (profiles || []).map((p) => {
    const ids = deptsByUser.get(p.id) || [];
    const primary = ids[0] ? deptById.get(ids[0]) : undefined;
    return {
      id: p.id,
      full_name: p.full_name,
      email: p.email,
      avatar_url: p.avatar_url,
      job_title: p.job_title,
      role: p.role,
      skills: p.skills || [],
      department_ids: ids,
      department_name: primary?.name ?? null,
      department_color: primary?.color ?? null,
    };
  });
}

export async function getActiveDepartments(): Promise<DepartmentLite[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("departments")
    .select("id, name, code, color, icon, coordinator_id")
    .eq("is_active", true)
    .order("name");
  return data || [];
}

export async function getProjectsLite(): Promise<ProjectLite[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("projects")
    .select("id, title, code, department_id, status")
    .not("status", "in", "(COMPLETED,CANCELLED)")
    .order("title");
  return data || [];
}

export interface ProfileDetail {
  id: string;
  full_name: string;
  email: string;
  avatar_url: string | null;
  role: string;
  job_title: string | null;
  skills: string[];
  phone: string | null;
  bio: string | null;
  weekly_capacity_hours: number;
  is_active: boolean;
  created_at: string;
  departments: { id: string; name: string; color: string; is_head: boolean }[];
}

export async function getProfileDetail(userId: string): Promise<ProfileDetail | null> {
  const supabase = await createClient();
  const [{ data: p }, { data: memberships }, { data: led }] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, full_name, email, avatar_url, role, job_title, skills, phone, bio, weekly_capacity_hours, is_active, created_at")
      .eq("id", userId)
      .maybeSingle(),
    supabase.from("department_members").select("departments(id, name, color, is_active)").eq("user_id", userId),
    supabase.from("departments").select("id, name, color").eq("coordinator_id", userId).eq("is_active", true),
  ]);
  if (!p) return null;
  const depts = new Map<string, { id: string; name: string; color: string; is_head: boolean }>();
  for (const d of led || []) depts.set(d.id, { ...d, is_head: true });
  for (const m of (memberships as unknown as { departments: { id: string; name: string; color: string; is_active: boolean } | null }[]) || []) {
    if (m.departments?.is_active && !depts.has(m.departments.id)) {
      depts.set(m.departments.id, { id: m.departments.id, name: m.departments.name, color: m.departments.color, is_head: false });
    }
  }
  return { ...p, skills: p.skills || [], departments: Array.from(depts.values()) };
}

export interface ActivityEntry {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
  actor_id: string | null;
  actor_name: string | null;
  department_id: string | null;
}

export async function getActivity(options: {
  actorId?: string;
  departmentId?: string;
  entityType?: string;
  action?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}): Promise<{ rows: ActivityEntry[]; total: number }> {
  const supabase = await createClient();
  let q = supabase
    .from("activity_logs")
    .select("id, action, entity_type, entity_id, details, created_at, actor_id, department_id, actor:profiles!activity_logs_actor_id_fkey(full_name)", { count: "exact" })
    .order("created_at", { ascending: false });
  if (options.actorId) q = q.eq("actor_id", options.actorId);
  if (options.departmentId) q = q.eq("department_id", options.departmentId);
  if (options.entityType) q = q.eq("entity_type", options.entityType);
  if (options.action) q = q.eq("action", options.action);
  if (options.from) q = q.gte("created_at", options.from);
  if (options.to) q = q.lt("created_at", options.to);
  const limit = options.limit ?? 50;
  const offset = options.offset ?? 0;
  const { data, count } = await q.range(offset, offset + limit - 1);
  type Raw = Omit<ActivityEntry, "actor_name" | "details"> & { details: unknown; actor: { full_name: string } | null };
  return {
    rows: ((data as unknown as Raw[]) || []).map(({ actor, ...r }) => ({
      ...r,
      details: (r.details as Record<string, unknown>) || {},
      actor_name: actor?.full_name ?? null,
    })),
    total: count ?? 0,
  };
}
