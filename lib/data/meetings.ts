import { createClient } from "@/lib/supabase/server";

export type MeetingStatus = "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
export type AttendeeStatus = "INVITED" | "ACCEPTED" | "TENTATIVE" | "DECLINED" | "ATTENDED" | "ABSENT" | "EXCUSED";

export interface MeetingListItem {
  id: string;
  title: string;
  description: string | null;
  department_id: string | null;
  department_name: string | null;
  department_color: string | null;
  scheduled_at: string;
  duration_min: number;
  location: string | null;
  meeting_link: string | null;
  status: MeetingStatus;
  created_by: string;
  attendees_count: number;
  my_status: AttendeeStatus | null;
  decisions_count: number;
}

type RawMeeting = {
  id: string;
  title: string;
  description: string | null;
  department_id: string | null;
  scheduled_at: string;
  duration_min: number;
  location: string | null;
  meeting_link: string | null;
  status: string;
  created_by: string;
  departments: { name: string; color: string } | null;
  meeting_attendees: { user_id: string; status: string }[];
  meeting_decisions: { count: number }[];
};

export async function getMeetings(options: { from?: string; to?: string; userId: string }): Promise<MeetingListItem[]> {
  const supabase = await createClient();
  let query = supabase
    .from("meetings")
    .select(
      "id, title, description, department_id, scheduled_at, duration_min, location, meeting_link, status, created_by, departments(name, color), meeting_attendees(user_id, status), meeting_decisions(count)"
    )
    .order("scheduled_at", { ascending: true });
  if (options.from) query = query.gte("scheduled_at", options.from);
  if (options.to) query = query.lt("scheduled_at", options.to);
  const { data, error } = await query.limit(500);
  if (error || !data) {
    console.error("getMeetings:", error?.message);
    return [];
  }
  return (data as unknown as RawMeeting[]).map((m) => ({
    id: m.id,
    title: m.title,
    description: m.description,
    department_id: m.department_id,
    department_name: m.departments?.name ?? null,
    department_color: m.departments?.color ?? null,
    scheduled_at: m.scheduled_at,
    duration_min: m.duration_min,
    location: m.location,
    meeting_link: m.meeting_link,
    status: m.status as MeetingStatus,
    created_by: m.created_by,
    attendees_count: m.meeting_attendees?.length ?? 0,
    my_status: (m.meeting_attendees?.find((a) => a.user_id === options.userId)?.status as AttendeeStatus) ?? null,
    decisions_count: m.meeting_decisions?.[0]?.count ?? 0,
  }));
}

export interface MeetingAttendeeItem {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  job_title: string | null;
  status: AttendeeStatus;
}

export interface MeetingDecisionItem {
  id: string;
  content: string;
  responsible_id: string | null;
  responsible_name: string | null;
  due_date: string | null;
  status: string;
  task_id: string | null;
  task_status: string | null;
  task_title: string | null;
  created_at: string;
  overdue: boolean;
}

export interface MeetingDocumentItem {
  id: string;
  title: string;
  file_name: string;
  mime_type: string | null;
  file_size: number;
  created_at: string;
}

export interface MeetingDetail {
  meeting: MeetingListItem & {
    agenda: string[];
    objectives: string | null;
    creator_name: string | null;
    created_at: string;
  };
  attendees: MeetingAttendeeItem[];
  minutes: { content: string; recorded_by_name: string | null; updated_at: string } | null;
  decisions: MeetingDecisionItem[];
  documents: MeetingDocumentItem[];
}

export async function getMeetingDetail(id: string, userId: string): Promise<MeetingDetail | null> {
  const supabase = await createClient();
  const { data: m, error } = await supabase
    .from("meetings")
    .select(
      "id, title, description, department_id, scheduled_at, duration_min, location, meeting_link, agenda, objectives, status, created_by, created_at, departments(name, color), creator:profiles!meetings_created_by_fkey(full_name)"
    )
    .eq("id", id)
    .maybeSingle();
  if (error || !m) return null;

  const [att, minutes, decisions, docs] = await Promise.all([
    supabase
      .from("meeting_attendees")
      .select("user_id, status, profiles(full_name, avatar_url, job_title)")
      .eq("meeting_id", id),
    supabase
      .from("meeting_minutes")
      .select("content, updated_at, recorder:profiles!meeting_minutes_recorded_by_fkey(full_name)")
      .eq("meeting_id", id)
      .maybeSingle(),
    supabase
      .from("meeting_decisions")
      .select(
        "id, content, responsible_id, due_date, status, task_id, created_at, responsible:profiles!meeting_decisions_responsible_id_fkey(full_name), task:tasks!meeting_decisions_task_id_fkey(title, status)"
      )
      .eq("meeting_id", id)
      .order("created_at"),
    supabase
      .from("documents")
      .select("id, title, file_name, mime_type, file_size, created_at")
      .eq("meeting_id", id)
      .eq("upload_status", "READY")
      .order("created_at", { ascending: false }),
  ]);

  type RawDetail = Omit<RawMeeting, "meeting_attendees" | "meeting_decisions"> & {
    agenda: unknown;
    objectives: string | null;
    created_at: string;
    creator: { full_name: string } | null;
  };
  type RawAtt = { user_id: string; status: string; profiles: { full_name: string; avatar_url: string | null; job_title: string | null } | null };
  type RawDec = {
    id: string;
    content: string;
    responsible_id: string | null;
    due_date: string | null;
    status: string;
    task_id: string | null;
    created_at: string;
    responsible: { full_name: string } | null;
    task: { title: string; status: string } | null;
  };
  const md = m as unknown as RawDetail;
  const attendees = ((att.data as unknown as RawAtt[]) || [])
    .map((a) => ({
      user_id: a.user_id,
      status: a.status as AttendeeStatus,
      full_name: a.profiles?.full_name ?? "Membre",
      avatar_url: a.profiles?.avatar_url ?? null,
      job_title: a.profiles?.job_title ?? null,
    }))
    .sort((a, b) => a.full_name.localeCompare(b.full_name, "fr"));
  const today = new Date().toISOString().slice(0, 10);
  const mins = minutes.data as unknown as { content: string; updated_at: string; recorder: { full_name: string } | null } | null;

  return {
    meeting: {
      id: md.id,
      title: md.title,
      description: md.description,
      department_id: md.department_id,
      department_name: md.departments?.name ?? null,
      department_color: md.departments?.color ?? null,
      scheduled_at: md.scheduled_at,
      duration_min: md.duration_min,
      location: md.location,
      meeting_link: md.meeting_link,
      status: md.status as MeetingStatus,
      created_by: md.created_by,
      attendees_count: attendees.length,
      my_status: attendees.find((a) => a.user_id === userId)?.status ?? null,
      decisions_count: (decisions.data || []).length,
      agenda: Array.isArray(md.agenda) ? (md.agenda as unknown[]).map(String) : [],
      objectives: md.objectives,
      creator_name: md.creator?.full_name ?? null,
      created_at: md.created_at,
    },
    attendees,
    minutes: mins ? { content: mins.content, updated_at: mins.updated_at, recorded_by_name: mins.recorder?.full_name ?? null } : null,
    decisions: ((decisions.data as unknown as RawDec[]) || []).map((d) => {
      const done = d.status === "DONE" || d.status === "CANCELLED";
      return {
        id: d.id,
        content: d.content,
        responsible_id: d.responsible_id,
        responsible_name: d.responsible?.full_name ?? null,
        due_date: d.due_date,
        status: d.status,
        task_id: d.task_id,
        task_status: d.task?.status ?? null,
        task_title: d.task?.title ?? null,
        created_at: d.created_at,
        overdue: !done && Boolean(d.due_date && d.due_date < today),
      };
    }),
    documents: ((docs.data as MeetingDocumentItem[]) || []).map((d) => ({ ...d, file_size: Number(d.file_size) })),
  };
}

export interface PendingDecision {
  id: string;
  content: string;
  due_date: string | null;
  status: string;
  meeting_id: string;
  meeting_title: string;
  responsible_name: string | null;
  overdue: boolean;
}

/** Meeting assistant: decisions not executed yet (RLS-scoped). */
export async function getPendingDecisions(limit = 20): Promise<PendingDecision[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("meeting_decisions")
    .select("id, content, due_date, status, meeting_id, meetings(title), responsible:profiles!meeting_decisions_responsible_id_fkey(full_name)")
    .in("status", ["PENDING", "IN_PROGRESS"])
    .order("due_date", { ascending: true, nullsFirst: false })
    .limit(limit);
  const today = new Date().toISOString().slice(0, 10);
  type Raw = {
    id: string;
    content: string;
    due_date: string | null;
    status: string;
    meeting_id: string;
    meetings: { title: string } | null;
    responsible: { full_name: string } | null;
  };
  return ((data as unknown as Raw[]) || []).map((d) => ({
    id: d.id,
    content: d.content,
    due_date: d.due_date,
    status: d.status,
    meeting_id: d.meeting_id,
    meeting_title: d.meetings?.title ?? "Réunion",
    responsible_name: d.responsible?.full_name ?? null,
    overdue: Boolean(d.due_date && d.due_date < today),
  }));
}
