import { createClient } from "@/lib/supabase/server";
import type { TaskPriority, TaskStatus } from "@/lib/labels";

export type { TaskPriority, TaskStatus };

export interface TaskAssigneeInfo {
  id: string;
  user_id: string;
  full_name: string;
  avatar_url: string | null;
}

export interface TaskListItem {
  id: string;
  project_id: string | null;
  project_title: string | null;
  project_code: string | null;
  department_id: string;
  department_name: string;
  department_code: string;
  department_color: string;
  title: string;
  description: string | null;
  acceptance_criteria: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  start_date: string | null;
  deadline: string | null;
  created_by: string | null;
  creator_name: string | null;
  coordinator_id: string | null;
  created_at: string;
  updated_at: string;
  complexity: number;
  estimated_hours: number | null;
  progress: number;
  required_skills: string[];
  completed_at: string | null;
  meeting_decision_id: string | null;
  comments_count: number;
  assignees: TaskAssigneeInfo[];
}

export interface TaskFilter {
  projectId?: string;
  departmentId?: string;
  status?: string;
  priority?: string;
  assigneeId?: string;
  search?: string;
  includeClosed?: boolean;
}

const TASK_SELECT = `
  id, project_id, department_id, title, description, acceptance_criteria, priority, status,
  start_date, deadline, created_by, coordinator_id, created_at, updated_at,
  complexity, estimated_hours, progress, required_skills, completed_at, meeting_decision_id,
  departments(name, code, color),
  projects(title, code),
  creator:profiles!tasks_created_by_fkey(full_name),
  task_assignees(id, user_id, profiles(full_name, avatar_url)),
  task_comments(count)
` as const;

type RawTask = {
  id: string;
  project_id: string | null;
  department_id: string;
  title: string;
  description: string | null;
  acceptance_criteria: string | null;
  priority: string;
  status: string;
  start_date: string | null;
  deadline: string | null;
  created_by: string | null;
  coordinator_id: string | null;
  created_at: string;
  updated_at: string;
  complexity: number;
  estimated_hours: number | null;
  progress: number;
  required_skills: string[];
  completed_at: string | null;
  meeting_decision_id: string | null;
  departments: { name: string; code: string; color: string } | null;
  projects: { title: string; code: string } | null;
  creator: { full_name: string } | null;
  task_assignees: { id: string; user_id: string; profiles: { full_name: string; avatar_url: string | null } | null }[];
  task_comments: { count: number }[];
};

export function mapTask(t: RawTask): TaskListItem {
  return {
    id: t.id,
    project_id: t.project_id,
    project_title: t.projects?.title ?? null,
    project_code: t.projects?.code ?? null,
    department_id: t.department_id,
    department_name: t.departments?.name ?? "—",
    department_code: t.departments?.code ?? "",
    department_color: t.departments?.color ?? "#64748B",
    title: t.title,
    description: t.description,
    acceptance_criteria: t.acceptance_criteria,
    priority: t.priority as TaskPriority,
    status: t.status as TaskStatus,
    start_date: t.start_date,
    deadline: t.deadline,
    created_by: t.created_by,
    creator_name: t.creator?.full_name ?? null,
    coordinator_id: t.coordinator_id,
    created_at: t.created_at,
    updated_at: t.updated_at,
    complexity: t.complexity ?? 2,
    estimated_hours: t.estimated_hours == null ? null : Number(t.estimated_hours),
    progress: t.progress ?? 0,
    required_skills: t.required_skills ?? [],
    completed_at: t.completed_at,
    meeting_decision_id: t.meeting_decision_id,
    comments_count: t.task_comments?.[0]?.count ?? 0,
    assignees: (t.task_assignees || []).map((a) => ({
      id: a.id,
      user_id: a.user_id,
      full_name: a.profiles?.full_name ?? "Membre",
      avatar_url: a.profiles?.avatar_url ?? null,
    })),
  };
}

/**
 * Tasks visible to the current user (RLS: executives all, heads their department,
 * collaborators their own assignments / creations).
 */
export async function getTasks(filter?: TaskFilter): Promise<TaskListItem[]> {
  const supabase = await createClient();

  let query = supabase.from("tasks").select(TASK_SELECT).order("deadline", { ascending: true, nullsFirst: false });

  if (filter?.status && filter.status !== "ALL") query = query.eq("status", filter.status);
  if (filter?.priority && filter.priority !== "ALL") query = query.eq("priority", filter.priority);
  if (filter?.departmentId && filter.departmentId !== "ALL") query = query.eq("department_id", filter.departmentId);
  if (filter?.projectId && filter.projectId !== "ALL") query = query.eq("project_id", filter.projectId);
  if (filter?.search) query = query.ilike("title", `%${filter.search.replace(/[%_]/g, "")}%`);

  const { data, error } = await query.limit(1000);
  if (error || !data) {
    console.error("getTasks:", error?.message);
    return [];
  }

  let tasks = (data as unknown as RawTask[]).map(mapTask);
  if (filter?.assigneeId) {
    tasks = tasks.filter((t) => t.assignees.some((a) => a.user_id === filter.assigneeId));
  }
  return tasks;
}

export interface TaskSubmissionItem {
  id: string;
  version: number;
  title: string;
  description: string;
  file_urls: string[];
  status: string;
  submitted_by: string;
  submitter_name: string;
  coordinateur_notes: string | null;
  super_admin_notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface TaskCommentItem {
  id: string;
  user_id: string;
  author_name: string;
  author_avatar: string | null;
  content: string;
  mentions: string[];
  created_at: string;
}

export interface TaskHistoryItem {
  id: string;
  action: string;
  actor_name: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export interface TaskAttachmentItem {
  id: string;
  title: string;
  file_name: string;
  mime_type: string | null;
  file_size: number;
  created_at: string;
  created_by_name: string | null;
  source: string;
  external_url: string | null;
}

export interface TaskDetail {
  task: TaskListItem;
  submissions: TaskSubmissionItem[];
  comments: TaskCommentItem[];
  history: TaskHistoryItem[];
  attachments: TaskAttachmentItem[];
  decision: { id: string; content: string; meeting_id: string; meeting_title: string | null } | null;
}

export async function getTaskDetail(taskId: string): Promise<TaskDetail | null> {
  const supabase = await createClient();

  const { data: raw, error } = await supabase.from("tasks").select(TASK_SELECT).eq("id", taskId).maybeSingle();
  if (error || !raw) return null;
  const task = mapTask(raw as unknown as RawTask);

  const [subs, comments, history, attachments, decision] = await Promise.all([
    supabase
      .from("task_submissions")
      .select("id, version, title, description, file_urls, status, submitted_by, coordinateur_notes, super_admin_notes, created_at, updated_at, submitter:profiles!task_submissions_submitted_by_fkey(full_name)")
      .eq("task_id", taskId)
      .order("version", { ascending: false }),
    supabase
      .from("task_comments")
      .select("id, user_id, content, mentions, created_at, author:profiles!task_comments_user_id_fkey(full_name, avatar_url)")
      .eq("task_id", taskId)
      .order("created_at", { ascending: true }),
    supabase
      .from("activity_logs")
      .select("id, action, details, created_at, actor:profiles!activity_logs_actor_id_fkey(full_name)")
      .eq("entity_type", "task")
      .eq("entity_id", taskId)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase
      .from("documents")
      .select("id, title, file_name, mime_type, file_size, created_at, source, external_url, upload_status, owner:profiles!documents_created_by_fkey(full_name)")
      .eq("task_id", taskId)
      .eq("upload_status", "READY")
      .order("created_at", { ascending: false }),
    task.meeting_decision_id
      ? supabase
          .from("meeting_decisions")
          .select("id, content, meeting_id, meetings(title)")
          .eq("id", task.meeting_decision_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  type RawSub = Omit<TaskSubmissionItem, "submitter_name" | "file_urls"> & {
    file_urls: unknown;
    submitter: { full_name: string } | null;
  };
  type RawComment = Omit<TaskCommentItem, "author_name" | "author_avatar"> & {
    author: { full_name: string; avatar_url: string | null } | null;
  };
  type RawLog = { id: string; action: string; details: unknown; created_at: string; actor: { full_name: string } | null };
  type RawDoc = Omit<TaskAttachmentItem, "created_by_name"> & { owner: { full_name: string } | null };
  type RawDecision = { id: string; content: string; meeting_id: string; meetings: { title: string } | null };

  const d = decision.data as unknown as RawDecision | null;

  return {
    task,
    submissions: ((subs.data as unknown as RawSub[]) || []).map((s) => ({
      ...s,
      file_urls: Array.isArray(s.file_urls) ? (s.file_urls as unknown[]).map(String) : [],
      submitter_name: s.submitter?.full_name ?? "Membre",
    })),
    comments: ((comments.data as unknown as RawComment[]) || []).map((c) => ({
      id: c.id,
      user_id: c.user_id,
      content: c.content,
      mentions: c.mentions || [],
      created_at: c.created_at,
      author_name: c.author?.full_name ?? "Membre",
      author_avatar: c.author?.avatar_url ?? null,
    })),
    history: ((history.data as unknown as RawLog[]) || []).map((h) => ({
      id: h.id,
      action: h.action,
      actor_name: h.actor?.full_name ?? null,
      details: (h.details as Record<string, unknown>) || {},
      created_at: h.created_at,
    })),
    attachments: ((attachments.data as unknown as RawDoc[]) || []).map((a) => ({
      id: a.id,
      title: a.title,
      file_name: a.file_name,
      mime_type: a.mime_type,
      file_size: Number(a.file_size),
      created_at: a.created_at,
      source: a.source,
      external_url: a.external_url,
      created_by_name: a.owner?.full_name ?? null,
    })),
    decision: d ? { id: d.id, content: d.content, meeting_id: d.meeting_id, meeting_title: d.meetings?.title ?? null } : null,
  };
}

export interface ValidationQueueItem {
  task: TaskListItem;
  submission: TaskSubmissionItem | null;
}

/** Tasks waiting for a validation decision (RLS-scoped to what the user can see). */
export async function getValidationQueue(): Promise<ValidationQueueItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("tasks")
    .select(TASK_SELECT)
    .in("status", ["SUBMITTED", "COORDINATOR_REVIEW", "SUPER_ADMIN_APPROVAL"])
    .order("updated_at", { ascending: true });
  const tasks = ((data as unknown as RawTask[]) || []).map(mapTask);
  if (!tasks.length) return [];
  const { data: subs } = await supabase
    .from("task_submissions")
    .select("id, task_id, version, title, description, file_urls, status, submitted_by, coordinateur_notes, super_admin_notes, created_at, updated_at, submitter:profiles!task_submissions_submitted_by_fkey(full_name)")
    .in("task_id", tasks.map((t) => t.id))
    .in("status", ["PENDING_COORDINATOR", "PENDING_SUPER_ADMIN"]);
  type RawSub = Omit<TaskSubmissionItem, "submitter_name" | "file_urls"> & {
    task_id: string;
    file_urls: unknown;
    submitter: { full_name: string } | null;
  };
  const byTask = new Map<string, TaskSubmissionItem>();
  for (const s of (subs as unknown as RawSub[]) || []) {
    byTask.set(s.task_id, {
      id: s.id,
      version: s.version,
      title: s.title,
      description: s.description,
      file_urls: Array.isArray(s.file_urls) ? (s.file_urls as unknown[]).map(String) : [],
      status: s.status,
      submitted_by: s.submitted_by,
      submitter_name: s.submitter?.full_name ?? "Membre",
      coordinateur_notes: s.coordinateur_notes,
      super_admin_notes: s.super_admin_notes,
      created_at: s.created_at,
      updated_at: s.updated_at,
    });
  }
  return tasks.map((task) => ({ task, submission: byTask.get(task.id) ?? null }));
}
