"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  assertActionProfile,
  AuthorizationError,
  canManageDepartment,
  isExecutiveRole,
  type AuthenticatedUserContext,
} from "@/lib/auth/rbac";
import { fail, invalid, ok, type ActionResponse } from "@/lib/action-utils";
import type { TablesUpdate } from "@/types/database";

const uuid = z.string().uuid("Identifiant invalide");

const MeetingSchema = z.object({
  title: z.string().trim().min(3, "Titre trop court").max(200),
  description: z.string().trim().max(4000).optional().nullable(),
  department_id: uuid.optional().nullable().or(z.literal("")).transform((v) => v || null),
  scheduled_at: z.string().datetime({ offset: true, message: "Date invalide" }),
  duration_min: z.coerce.number().int().min(5).max(600),
  location: z.string().trim().max(200).optional().nullable(),
  meeting_link: z.string().trim().url("Lien invalide").max(500).optional().nullable().or(z.literal("")).transform((v) => v || null),
  agenda: z.array(z.string().trim().min(1).max(300)).max(30).default([]),
  objectives: z.string().trim().max(2000).optional().nullable(),
  participant_ids: z.array(uuid).max(100).default([]),
});

function revalidateMeeting(id?: string) {
  revalidatePath("/dashboard/meetings");
  if (id) revalidatePath(`/dashboard/meetings/${id}`);
  revalidatePath("/dashboard");
}

function canCreateIn(ctx: AuthenticatedUserContext, departmentId: string | null) {
  if (isExecutiveRole(ctx.profile.role)) return true;
  return Boolean(departmentId && ctx.managedDepartmentIds.includes(departmentId));
}

async function loadMeeting(supabase: Awaited<ReturnType<typeof createClient>>, id: string) {
  const { data } = await supabase
    .from("meetings")
    .select("id, title, department_id, status, created_by, scheduled_at, duration_min")
    .eq("id", id)
    .maybeSingle();
  if (!data) throw new AuthorizationError("Réunion introuvable ou accès refusé.", 404);
  return data;
}

function assertManage(ctx: AuthenticatedUserContext, meeting: { department_id: string | null }) {
  if (isExecutiveRole(ctx.profile.role)) return;
  if (meeting.department_id && canManageDepartment(ctx, meeting.department_id)) return;
  throw new AuthorizationError("Seuls l'organisateur du département ou la direction peuvent gérer cette réunion.");
}

export async function createMeetingAction(raw: unknown): Promise<ActionResponse<{ id: string }>> {
  try {
    const ctx = await assertActionProfile();
    const parsed = MeetingSchema.safeParse(raw);
    if (!parsed.success) return invalid(parsed.error.flatten().fieldErrors, "Réunion invalide");
    const d = parsed.data;
    if (!canCreateIn(ctx, d.department_id)) {
      throw new AuthorizationError("Vous ne pouvez planifier des réunions que pour votre département.");
    }

    const supabase = await createClient();
    const { data: meeting, error } = await supabase
      .from("meetings")
      .insert({
        title: d.title,
        description: d.description || null,
        department_id: d.department_id,
        scheduled_at: d.scheduled_at,
        duration_min: d.duration_min,
        location: d.location || null,
        meeting_link: d.meeting_link,
        agenda: d.agenda,
        objectives: d.objectives || null,
        status: "SCHEDULED",
        created_by: ctx.user.id,
      })
      .select("id")
      .single();
    if (error || !meeting) throw error ?? new Error("Création impossible");

    const ids = Array.from(new Set([ctx.user.id, ...d.participant_ids]));
    const { error: aErr } = await supabase.from("meeting_attendees").insert(
      ids.map((user_id) => ({ meeting_id: meeting.id, user_id, status: user_id === ctx.user.id ? "ACCEPTED" : "INVITED" }))
    );
    if (aErr) throw aErr;

    revalidateMeeting(meeting.id);
    return ok("Réunion planifiée, les participants sont notifiés.", meeting);
  } catch (err) {
    return fail(err, "Planification impossible.");
  }
}

export async function updateMeetingAction(id: string, raw: unknown): Promise<ActionResponse> {
  try {
    const meetingId = uuid.parse(id);
    const ctx = await assertActionProfile();
    const parsed = MeetingSchema.safeParse(raw);
    if (!parsed.success) return invalid(parsed.error.flatten().fieldErrors, "Réunion invalide");
    const d = parsed.data;
    const supabase = await createClient();
    const current = await loadMeeting(supabase, meetingId);
    assertManage(ctx, current);
    if (!canCreateIn(ctx, d.department_id)) throw new AuthorizationError("Département non autorisé.");

    const { error } = await supabase
      .from("meetings")
      .update({
        title: d.title,
        description: d.description || null,
        department_id: d.department_id,
        scheduled_at: d.scheduled_at,
        duration_min: d.duration_min,
        location: d.location || null,
        meeting_link: d.meeting_link,
        agenda: d.agenda,
        objectives: d.objectives || null,
      })
      .eq("id", meetingId);
    if (error) throw error;

    // Sync participants (new ones get invited and notified)
    const { data: existing } = await supabase.from("meeting_attendees").select("user_id").eq("meeting_id", meetingId);
    const have = new Set((existing || []).map((a) => a.user_id));
    const want = new Set([...d.participant_ids, ctx.user.id]);
    const toAdd = [...want].filter((u) => !have.has(u));
    const toRemove = [...have].filter((u) => !want.has(u));
    if (toAdd.length) {
      await supabase.from("meeting_attendees").insert(toAdd.map((user_id) => ({ meeting_id: meetingId, user_id, status: "INVITED" })));
    }
    if (toRemove.length) {
      await supabase.from("meeting_attendees").delete().eq("meeting_id", meetingId).in("user_id", toRemove);
    }

    revalidateMeeting(meetingId);
    return ok("Réunion mise à jour.");
  } catch (err) {
    return fail(err, "Mise à jour impossible.");
  }
}

export async function updateMeetingStatusAction(
  id: string,
  status: "SCHEDULED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED"
): Promise<ActionResponse> {
  try {
    const meetingId = uuid.parse(id);
    const value = z.enum(["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]).parse(status);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const meeting = await loadMeeting(supabase, meetingId);
    assertManage(ctx, meeting);
    const { error } = await supabase.from("meetings").update({ status: value }).eq("id", meetingId);
    if (error) throw error;

    // When a meeting completes, confirmed participants not marked are considered present
    if (value === "COMPLETED") {
      await supabase
        .from("meeting_attendees")
        .update({ status: "ATTENDED" })
        .eq("meeting_id", meetingId)
        .eq("status", "ACCEPTED");
    }
    revalidateMeeting(meetingId);
    const labels = { SCHEDULED: "replanifiée", IN_PROGRESS: "démarrée", COMPLETED: "terminée", CANCELLED: "annulée" };
    return ok(`Réunion ${labels[value]}.`);
  } catch (err) {
    return fail(err);
  }
}

export async function deleteMeetingAction(id: string): Promise<ActionResponse> {
  try {
    const meetingId = uuid.parse(id);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const meeting = await loadMeeting(supabase, meetingId);
    assertManage(ctx, meeting);
    const { error } = await supabase.from("meetings").delete().eq("id", meetingId);
    if (error) throw error;
    revalidateMeeting();
    return ok("Réunion supprimée.");
  } catch (err) {
    return fail(err, "Suppression impossible.");
  }
}

/** RSVP of the current user. */
export async function rsvpMeetingAction(id: string, status: "ACCEPTED" | "DECLINED" | "TENTATIVE"): Promise<ActionResponse> {
  try {
    const meetingId = uuid.parse(id);
    const value = z.enum(["ACCEPTED", "DECLINED", "TENTATIVE"]).parse(status);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("meeting_attendees")
      .update({ status: value })
      .eq("meeting_id", meetingId)
      .eq("user_id", ctx.user.id)
      .select("id");
    if (error) throw error;
    if (!data?.length) {
      const { error: insErr } = await supabase
        .from("meeting_attendees")
        .insert({ meeting_id: meetingId, user_id: ctx.user.id, status: value });
      if (insErr) throw insErr;
    }
    revalidateMeeting(meetingId);
    return ok(value === "ACCEPTED" ? "Présence confirmée." : value === "DECLINED" ? "Invitation déclinée." : "Réponse enregistrée.");
  } catch (err) {
    return fail(err);
  }
}

/** Attendance sheet (organizer). */
export async function markAttendanceAction(
  id: string,
  updates: { user_id: string; status: "ATTENDED" | "ABSENT" | "EXCUSED" }[]
): Promise<ActionResponse> {
  try {
    const meetingId = uuid.parse(id);
    const rows = z
      .array(z.object({ user_id: uuid, status: z.enum(["ATTENDED", "ABSENT", "EXCUSED"]) }))
      .max(200)
      .parse(updates);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const meeting = await loadMeeting(supabase, meetingId);
    assertManage(ctx, meeting);
    for (const r of rows) {
      const { error } = await supabase
        .from("meeting_attendees")
        .update({ status: r.status })
        .eq("meeting_id", meetingId)
        .eq("user_id", r.user_id);
      if (error) throw error;
    }
    revalidateMeeting(meetingId);
    return ok("Feuille de présence enregistrée.");
  } catch (err) {
    return fail(err);
  }
}

/** Minutes (compte rendu). */
export async function saveMinutesAction(id: string, content: string): Promise<ActionResponse> {
  try {
    const meetingId = uuid.parse(id);
    const text = z.string().trim().min(3, "Compte rendu trop court").max(20000).parse(content);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const meeting = await loadMeeting(supabase, meetingId);
    assertManage(ctx, meeting);
    const { error } = await supabase
      .from("meeting_minutes")
      .upsert({ meeting_id: meetingId, recorded_by: ctx.user.id, content: text }, { onConflict: "meeting_id" });
    if (error) throw error;
    revalidateMeeting(meetingId);
    return ok("Compte rendu enregistré.");
  } catch (err) {
    return fail(err, "Enregistrement impossible.");
  }
}

const DecisionSchema = z.object({
  content: z.string().trim().min(2, "Décision trop courte").max(2000),
  responsible_id: uuid.optional().nullable().or(z.literal("")).transform((v) => v || null),
  due_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => v || null),
});

export async function addDecisionAction(meetingId: string, raw: unknown): Promise<ActionResponse<{ id: string }>> {
  try {
    const id = uuid.parse(meetingId);
    const parsed = DecisionSchema.safeParse(raw);
    if (!parsed.success) return invalid(parsed.error.flatten().fieldErrors, "Décision invalide");
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const meeting = await loadMeeting(supabase, id);
    assertManage(ctx, meeting);
    const { data, error } = await supabase
      .from("meeting_decisions")
      .insert({ meeting_id: id, ...parsed.data, created_by: ctx.user.id })
      .select("id")
      .single();
    if (error || !data) throw error ?? new Error("Ajout impossible");
    revalidateMeeting(id);
    return ok("Décision ajoutée.", data);
  } catch (err) {
    return fail(err);
  }
}

export async function updateDecisionAction(
  decisionId: string,
  raw: { status?: string; responsible_id?: string | null; due_date?: string | null; content?: string }
): Promise<ActionResponse> {
  try {
    const id = uuid.parse(decisionId);
    const patch = DecisionSchema.partial()
      .extend({ status: z.enum(["PENDING", "IN_PROGRESS", "DONE", "CANCELLED"]).optional() })
      .parse(raw);
    await assertActionProfile();
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("meeting_decisions")
      .update(Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as TablesUpdate<"meeting_decisions">)
      .eq("id", id)
      .select("meeting_id");
    if (error) throw error;
    if (!data?.length) throw new AuthorizationError("Décision introuvable ou non autorisée.");
    revalidateMeeting(data[0].meeting_id);
    return ok("Décision mise à jour.");
  } catch (err) {
    return fail(err);
  }
}

export async function deleteDecisionAction(decisionId: string): Promise<ActionResponse> {
  try {
    const id = uuid.parse(decisionId);
    await assertActionProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.from("meeting_decisions").delete().eq("id", id).select("meeting_id");
    if (error) throw error;
    if (!data?.length) throw new AuthorizationError("Suppression non autorisée.");
    revalidateMeeting(data[0].meeting_id);
    return ok("Décision supprimée.");
  } catch (err) {
    return fail(err);
  }
}

/**
 * Meeting assistant: turns decisions into tasks (one per decision), assigned to the
 * decision owner, due on the decision due date, linked back to the decision.
 */
export async function generateTasksFromDecisionsAction(
  meetingId: string,
  decisionIds: string[],
  options: { priority?: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"; complexity?: number } = {}
): Promise<ActionResponse<{ created: number }>> {
  try {
    const id = uuid.parse(meetingId);
    const ids = z.array(uuid).min(1, "Sélectionnez au moins une décision").max(50).parse(decisionIds);
    const opts = z
      .object({
        priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
        complexity: z.coerce.number().int().min(1).max(5).default(2),
      })
      .parse(options);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const meeting = await loadMeeting(supabase, id);
    assertManage(ctx, meeting);

    const { data: decisions, error } = await supabase
      .from("meeting_decisions")
      .select("id, content, responsible_id, due_date, task_id")
      .eq("meeting_id", id)
      .in("id", ids);
    if (error) throw error;

    let created = 0;
    for (const d of decisions || []) {
      if (d.task_id) continue;
      // Department: the meeting's, otherwise the owner's first department
      let departmentId = meeting.department_id;
      if (!departmentId && d.responsible_id) {
        const { data: dm } = await supabase
          .from("department_members")
          .select("department_id")
          .eq("user_id", d.responsible_id)
          .limit(1)
          .maybeSingle();
        departmentId = dm?.department_id ?? null;
      }
      if (!departmentId) continue;
      if (!canManageDepartment(ctx, departmentId)) continue;

      const deadline = d.due_date ? new Date(`${d.due_date}T18:00:00`).toISOString() : null;
      const { data: dept } = await supabase.from("departments").select("coordinator_id").eq("id", departmentId).maybeSingle();
      const { data: task, error: tErr } = await supabase
        .from("tasks")
        .insert({
          department_id: departmentId,
          title: d.content.length > 180 ? `${d.content.slice(0, 177)}…` : d.content,
          description: `Tâche générée depuis la réunion « ${meeting.title} ».\n\nDécision : ${d.content}`,
          priority: opts.priority,
          complexity: opts.complexity,
          status: "TODO",
          deadline,
          created_by: ctx.user.id,
          coordinator_id: dept?.coordinator_id ?? null,
          meeting_decision_id: d.id,
        })
        .select("id")
        .single();
      if (tErr || !task) throw tErr ?? new Error("Création impossible");
      if (d.responsible_id) {
        await supabase.from("task_assignees").insert({ task_id: task.id, user_id: d.responsible_id });
      }
      await supabase.from("meeting_decisions").update({ task_id: task.id, status: "IN_PROGRESS" }).eq("id", d.id);
      created++;
    }

    revalidateMeeting(id);
    revalidatePath("/dashboard/tasks");
    return ok(created ? `${created} tâche(s) générée(s) et attribuée(s).` : "Aucune nouvelle tâche à générer.", { created });
  } catch (err) {
    return fail(err, "Génération des tâches impossible.");
  }
}

export interface ConflictItem {
  user_id: string;
  full_name: string;
  conflict_type: "MEETING" | "DEADLINE";
  label: string;
  starts_at: string;
}

/** Smart planning: overlapping meetings / critical deadlines for the participants. */
export async function checkMeetingConflictsAction(input: {
  participant_ids: string[];
  scheduled_at: string;
  duration_min: number;
  exclude_meeting_id?: string | null;
}): Promise<ActionResponse<ConflictItem[]>> {
  try {
    const p = z
      .object({
        participant_ids: z.array(uuid).max(100),
        scheduled_at: z.string().datetime({ offset: true }),
        duration_min: z.coerce.number().int().min(5).max(600),
        exclude_meeting_id: uuid.nullable().optional(),
      })
      .parse(input);
    if (!p.participant_ids.length) return ok("", []);
    await assertActionProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("get_meeting_conflicts", {
      p_user_ids: p.participant_ids,
      p_start: p.scheduled_at,
      p_duration_min: p.duration_min,
      p_exclude_meeting: p.exclude_meeting_id ?? undefined,
    });
    if (error) throw error;
    return ok(
      "",
      (data || []).map((c) => ({
        user_id: c.user_id ?? "",
        full_name: c.full_name ?? "",
        conflict_type: (c.conflict_type as "MEETING" | "DEADLINE") ?? "MEETING",
        label: c.label ?? "",
        starts_at: c.starts_at ?? "",
      }))
    );
  } catch (err) {
    return fail(err, "Vérification des conflits impossible.");
  }
}
