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
import type { BoardColumn, TaskStatus } from "@/lib/labels";
import type { TablesUpdate } from "@/types/database";

const uuid = z.string().uuid("Identifiant invalide");
const optionalText = z
  .string()
  .trim()
  .max(5000)
  .optional()
  .nullable()
  .transform((v) => (v ? v : null));

const TaskFieldsSchema = z.object({
  title: z.string().trim().min(3, "Le titre doit comporter au moins 3 caractères").max(200),
  description: optionalText,
  acceptance_criteria: optionalText,
  project_id: uuid.optional().nullable().or(z.literal("")).transform((v) => v || null),
  department_id: uuid,
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  deadline: z.string().datetime({ offset: true }).optional().nullable().or(z.literal("")).transform((v) => v || null),
  start_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date de début invalide")
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => v || null),
  complexity: z.coerce.number().int().min(1).max(5).default(2),
  estimated_hours: z.coerce
    .number()
    .positive()
    .max(1000)
    .optional()
    .nullable()
    .or(z.literal(""))
    .transform((v) => (v === "" || v == null ? null : Number(v))),
  required_skills: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  assignee_ids: z.array(uuid).max(10).default([]),
  meeting_decision_id: uuid.optional().nullable(),
});

const TaskCreateSchema = TaskFieldsSchema.refine(
  (d) => !d.deadline || !d.start_date || new Date(d.deadline) >= new Date(`${d.start_date}T00:00:00`),
  { message: "La deadline doit être postérieure à la date de début", path: ["deadline"] }
);

const TaskUpdateSchema = TaskFieldsSchema.partial().extend({
  assignee_ids: z.array(uuid).max(10).optional(),
});

const StatusSchema = z.enum([
  "BACKLOG",
  "TODO",
  "IN_PROGRESS",
  "COORDINATOR_REVIEW",
  "SUPER_ADMIN_APPROVAL",
  "APPROVED",
  "REVISION_REQUIRED",
  "REJECTED",
  "DONE",
  "CANCELLED",
]);

const DeliverableSchema = z.object({
  taskId: uuid,
  title: z.string().trim().min(3, "Le titre du livrable doit comporter au moins 3 caractères").max(200),
  description: z.string().trim().min(3, "Décrivez le livrable (3 caractères minimum)").max(4000),
  fileUrls: z.array(z.string().trim().url("Lien invalide").max(1000)).max(20).default([]),
});

function revalidateTaskViews(taskId?: string) {
  revalidatePath("/dashboard/tasks");
  if (taskId) revalidatePath(`/dashboard/tasks/${taskId}`);
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/approvals");
}

async function loadTask(supabase: Awaited<ReturnType<typeof createClient>>, taskId: string) {
  const { data, error } = await supabase
    .from("tasks")
    .select("id, title, department_id, status, project_id")
    .eq("id", taskId)
    .maybeSingle();
  if (error || !data) throw new AuthorizationError("Tâche introuvable ou accès refusé.", 404);
  return data;
}

async function isAssignee(supabase: Awaited<ReturnType<typeof createClient>>, taskId: string, userId: string) {
  const { data } = await supabase
    .from("task_assignees")
    .select("id")
    .eq("task_id", taskId)
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data);
}

async function syncAssignees(
  supabase: Awaited<ReturnType<typeof createClient>>,
  taskId: string,
  assigneeIds: string[]
) {
  const { data: current } = await supabase.from("task_assignees").select("user_id").eq("task_id", taskId);
  const currentIds = new Set((current || []).map((r) => r.user_id));
  const wanted = new Set(assigneeIds);
  const toRemove = [...currentIds].filter((id) => !wanted.has(id));
  const toAdd = [...wanted].filter((id) => !currentIds.has(id));
  if (toRemove.length) {
    const { error } = await supabase.from("task_assignees").delete().eq("task_id", taskId).in("user_id", toRemove);
    if (error) throw error;
  }
  if (toAdd.length) {
    const { error } = await supabase.from("task_assignees").insert(toAdd.map((user_id) => ({ task_id: taskId, user_id })));
    if (error) throw error;
  }
}

/** Create a task (department head of the target department, or executive). */
export async function createTaskAction(rawInput: unknown): Promise<ActionResponse<{ id: string; title: string }>> {
  try {
    const ctx = await assertActionProfile();
    const parsed = TaskCreateSchema.safeParse(rawInput);
    if (!parsed.success) return invalid(parsed.error.flatten().fieldErrors, "Tâche invalide");
    const data = parsed.data;

    if (!canManageDepartment(ctx, data.department_id)) {
      throw new AuthorizationError("Seuls le chef du département ou la direction peuvent créer des tâches ici.");
    }

    const supabase = await createClient();
    const { data: dept } = await supabase
      .from("departments")
      .select("coordinator_id")
      .eq("id", data.department_id)
      .maybeSingle();

    const { data: task, error } = await supabase
      .from("tasks")
      .insert({
        title: data.title,
        description: data.description,
        acceptance_criteria: data.acceptance_criteria,
        project_id: data.project_id,
        department_id: data.department_id,
        priority: data.priority,
        status: "TODO",
        start_date: data.start_date,
        deadline: data.deadline,
        complexity: data.complexity,
        estimated_hours: data.estimated_hours,
        required_skills: data.required_skills,
        meeting_decision_id: data.meeting_decision_id ?? null,
        created_by: ctx.user.id,
        coordinator_id: dept?.coordinator_id ?? null,
      })
      .select("id, title")
      .single();
    if (error || !task) throw error ?? new Error("Création impossible");

    if (data.assignee_ids.length) {
      const { error: aErr } = await supabase
        .from("task_assignees")
        .insert(data.assignee_ids.map((user_id) => ({ task_id: task.id, user_id })));
      if (aErr) throw aErr;
    }

    if (data.meeting_decision_id) {
      await supabase
        .from("meeting_decisions")
        .update({ task_id: task.id, status: "IN_PROGRESS" })
        .eq("id", data.meeting_decision_id);
    }

    revalidateTaskViews(task.id);
    return ok(`Tâche « ${task.title} » créée.`, task);
  } catch (err) {
    return fail(err, "Erreur lors de la création de la tâche.");
  }
}

/** Update the definition of a task (head / executive). */
export async function updateTaskAction(taskId: string, rawInput: unknown): Promise<ActionResponse> {
  try {
    const id = uuid.parse(taskId);
    const ctx = await assertActionProfile();
    const parsed = TaskUpdateSchema.safeParse(rawInput);
    if (!parsed.success) return invalid(parsed.error.flatten().fieldErrors, "Modification invalide");

    const supabase = await createClient();
    const task = await loadTask(supabase, id);
    if (!canManageDepartment(ctx, task.department_id)) {
      throw new AuthorizationError("Vous n'avez pas l'autorisation de modifier cette tâche.");
    }

    const { assignee_ids, ...fields } = parsed.data;
    const payload: TablesUpdate<"tasks"> = {};
    for (const [key, value] of Object.entries(fields)) {
      if (value !== undefined) (payload as Record<string, unknown>)[key] = value;
    }
    if (payload.department_id && payload.department_id !== task.department_id && !isExecutiveRole(ctx.profile.role)) {
      throw new AuthorizationError("Seule la direction peut transférer une tâche vers un autre département.");
    }

    if (Object.keys(payload).length) {
      const { error } = await supabase.from("tasks").update(payload).eq("id", id);
      if (error) throw error;
    }
    if (assignee_ids) await syncAssignees(supabase, id, assignee_ids);

    revalidateTaskViews(id);
    return ok("Tâche mise à jour.");
  } catch (err) {
    return fail(err, "Erreur lors de la mise à jour.");
  }
}

/** Replace the assignees of a task (head / executive). */
export async function assignTaskMembersAction(taskId: string, assigneeIds: string[]): Promise<ActionResponse> {
  try {
    const id = uuid.parse(taskId);
    const ids = z.array(uuid).max(10).parse(assigneeIds);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const task = await loadTask(supabase, id);
    if (!canManageDepartment(ctx, task.department_id)) {
      throw new AuthorizationError("Seuls le chef du département ou la direction peuvent attribuer cette tâche.");
    }
    await syncAssignees(supabase, id, ids);
    revalidateTaskViews(id);
    return ok("Attribution mise à jour.");
  } catch (err) {
    return fail(err, "Erreur lors de l'attribution.");
  }
}

/** Generic status change. Business rules are enforced again by database triggers. */
export async function updateTaskStatusAction(taskId: string, newStatus: TaskStatus): Promise<ActionResponse> {
  try {
    const id = uuid.parse(taskId);
    const status = StatusSchema.parse(newStatus);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const task = await loadTask(supabase, id);

    const manager = canManageDepartment(ctx, task.department_id);
    if (!manager) {
      if (!(await isAssignee(supabase, id, ctx.user.id))) {
        throw new AuthorizationError("Vous n'êtes pas assigné(e) à cette tâche.");
      }
      if (status !== "TODO" && status !== "IN_PROGRESS") {
        throw new AuthorizationError("Pour envoyer en validation, déposez un livrable.");
      }
    }
    if ((status === "APPROVED" || status === "DONE") && !isExecutiveRole(ctx.profile.role)) {
      throw new AuthorizationError("La validation définitive est réservée au Super Admin et au Manager général.");
    }

    const { error } = await supabase.from("tasks").update({ status }).eq("id", id);
    if (error) throw error;
    revalidateTaskViews(id);
    return ok("Statut mis à jour.");
  } catch (err) {
    return fail(err, "Changement de statut impossible.");
  }
}

const ProgressNoteSchema = z
  .string()
  .trim()
  .max(1000, "Note trop longue (1 000 caractères maximum)")
  .optional()
  .nullable()
  .transform((v) => (v ? v : null));

/**
 * Report progress (assignee or head). An optional note is published as a task
 * comment, so the person who handed out the task (and the head) are notified.
 */
export async function updateTaskProgressAction(
  taskId: string,
  progress: number,
  note?: string | null
): Promise<ActionResponse<{ progress: number; status: string }>> {
  try {
    const id = uuid.parse(taskId);
    const value = z.coerce.number().int().min(0).max(100).parse(progress);
    const parsedNote = ProgressNoteSchema.safeParse(note);
    if (!parsedNote.success) return invalid({ note: parsedNote.error.issues.map((i) => i.message) }, "Note invalide");
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const task = await loadTask(supabase, id);
    if (!canManageDepartment(ctx, task.department_id) && !(await isAssignee(supabase, id, ctx.user.id))) {
      throw new AuthorizationError("Vous n'êtes pas assigné(e) à cette tâche.");
    }
    if (!["BACKLOG", "TODO", "IN_PROGRESS", "REVISION_REQUIRED"].includes(task.status)) {
      throw new AuthorizationError("L'avancement ne peut plus être modifié : la tâche est en validation ou clôturée.");
    }
    const patch: { progress: number; status?: string } = { progress: value };
    if (value > 0 && (task.status === "TODO" || task.status === "BACKLOG")) patch.status = "IN_PROGRESS";
    const { error } = await supabase.from("tasks").update(patch).eq("id", id);
    if (error) throw error;

    if (parsedNote.data) {
      const { error: cErr } = await supabase
        .from("task_comments")
        .insert({ task_id: id, user_id: ctx.user.id, content: `📈 Avancement ${value} % — ${parsedNote.data}`, mentions: [] });
      if (cErr) throw cErr;
    }

    revalidateTaskViews(id);
    revalidatePath("/dashboard/evaluation");
    return ok(
      value === 100 ? "Avancement : 100 % — pensez à envoyer le livrable en validation." : `Avancement : ${value} %`,
      { progress: value, status: patch.status ?? task.status }
    );
  } catch (err) {
    return fail(err, "Mise à jour de l'avancement impossible.");
  }
}

export type BoardMoveResult = {
  status?: TaskStatus;
  needsDeliverable?: boolean;
  needsReason?: boolean;
};

/**
 * Kanban drag & drop. Columns map onto the validation workflow:
 * - todo / in_progress: direct status change
 * - validation: requires a deliverable (client opens the submission form)
 * - done: head → forwards for final approval; executive → approves / closes
 * - refused: requires a reason (client opens the refusal form)
 */
export async function moveTaskOnBoardAction(taskId: string, column: BoardColumn): Promise<ActionResponse<BoardMoveResult>> {
  try {
    const id = uuid.parse(taskId);
    const target = z.enum(["todo", "in_progress", "validation", "done", "refused"]).parse(column);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const task = await loadTask(supabase, id);
    const manager = canManageDepartment(ctx, task.department_id);
    const executive = isExecutiveRole(ctx.profile.role);

    if (target === "todo" || target === "in_progress") {
      const status: TaskStatus = target === "todo" ? "TODO" : "IN_PROGRESS";
      const res = await updateTaskStatusAction(id, status);
      return res.success ? ok(res.message, { status }) : { success: false, message: res.message };
    }

    if (target === "validation") {
      if (["COORDINATOR_REVIEW", "SUPER_ADMIN_APPROVAL", "SUBMITTED"].includes(task.status)) {
        return ok("La tâche est déjà en validation.", { status: task.status as TaskStatus });
      }
      return ok("Déposez le livrable pour envoyer la tâche en validation.", { needsDeliverable: true });
    }

    if (target === "refused") {
      if (!manager) throw new AuthorizationError("Seul un responsable peut refuser une tâche.");
      return ok("Indiquez le motif du refus.", { needsReason: true });
    }

    // target === "done"
    if (executive) {
      const res = await reviewTaskAction(id, "APPROVE", "Validé depuis le tableau Kanban.");
      return res.success ? ok(res.message, { status: "APPROVED" }) : { success: false, message: res.message };
    }
    if (manager && task.status === "COORDINATOR_REVIEW") {
      const res = await reviewTaskAction(id, "FORWARD", "Validé par le chef de département.");
      return res.success ? ok(res.message, { status: "SUPER_ADMIN_APPROVAL" }) : { success: false, message: res.message };
    }
    throw new AuthorizationError(
      manager
        ? "La tâche doit d'abord être soumise (livrable) avant d'être validée."
        : "Seuls les responsables peuvent valider une tâche."
    );
  } catch (err) {
    return fail(err, "Déplacement impossible.");
  }
}

type ReviewDecision = "FORWARD" | "REVISION" | "APPROVE" | "REJECT";

/**
 * Validation workflow on the latest pending deliverable.
 * Head of department: FORWARD (to final approval), REVISION, REJECT.
 * Executive (Super Admin / Manager): APPROVE, REVISION, REJECT — also closes tasks without deliverable.
 */
export async function reviewTaskAction(taskId: string, decision: ReviewDecision, notes?: string): Promise<ActionResponse> {
  try {
    const id = uuid.parse(taskId);
    const kind = z.enum(["FORWARD", "REVISION", "APPROVE", "REJECT"]).parse(decision);
    const reason = (notes || "").trim().slice(0, 1000);
    if ((kind === "REVISION" || kind === "REJECT") && reason.length < 3) {
      return { success: false, message: "Merci de préciser le motif (3 caractères minimum)." };
    }

    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const task = await loadTask(supabase, id);
    const executive = isExecutiveRole(ctx.profile.role);
    const head = canManageDepartment(ctx, task.department_id);
    if (!head) throw new AuthorizationError("Vous n'êtes pas responsable de cette tâche.");
    if (kind === "APPROVE" && !executive) {
      throw new AuthorizationError("La validation définitive est réservée à la direction.");
    }

    const { data: pending } = await supabase
      .from("task_submissions")
      .select("id, status, version")
      .eq("task_id", id)
      .in("status", ["PENDING_COORDINATOR", "PENDING_SUPER_ADMIN"])
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (kind === "FORWARD" && (!pending || pending.status !== "PENDING_COORDINATOR")) {
      throw new AuthorizationError("Aucun livrable en attente de validation par le chef de département.");
    }
    if (!pending && kind === "REVISION") {
      throw new AuthorizationError("Aucun livrable à réviser.");
    }

    const now = new Date().toISOString();
    let subPatch: TablesUpdate<"task_submissions"> | null = null;
    let taskStatus: TaskStatus;
    let history: string;

    switch (kind) {
      case "FORWARD":
        subPatch = { status: "PENDING_SUPER_ADMIN", coordinator_id: ctx.user.id, coordinateur_notes: reason || null, reviewed_by_coordinator_at: now };
        taskStatus = "SUPER_ADMIN_APPROVAL";
        history = "COORDINATOR_FORWARDED";
        break;
      case "REVISION":
        subPatch = executive && pending?.status === "PENDING_SUPER_ADMIN"
          ? { status: "REVISION_REQUIRED", super_admin_notes: reason }
          : { status: "REVISION_REQUIRED", coordinator_id: ctx.user.id, coordinateur_notes: reason, reviewed_by_coordinator_at: now };
        taskStatus = "REVISION_REQUIRED";
        history = executive && pending?.status === "PENDING_SUPER_ADMIN" ? "SUPER_ADMIN_REQUESTED_REVISION" : "COORDINATOR_REQUESTED_REVISION";
        break;
      case "APPROVE":
        subPatch = pending ? { status: "APPROVED", super_admin_notes: reason || "Validé." } : null;
        taskStatus = pending ? "APPROVED" : "DONE";
        history = "SUPER_ADMIN_APPROVED";
        break;
      case "REJECT":
      default:
        subPatch = pending
          ? executive
            ? { status: "REJECTED", super_admin_notes: reason }
            : { status: "REJECTED", coordinator_id: ctx.user.id, coordinateur_notes: reason, reviewed_by_coordinator_at: now }
          : null;
        taskStatus = "REJECTED";
        history = executive ? "SUPER_ADMIN_REJECTED" : "COORDINATOR_REJECTED";
        break;
    }

    if (pending && subPatch) {
      const { error: subErr } = await supabase.from("task_submissions").update(subPatch).eq("id", pending.id);
      if (subErr) throw subErr;
    }
    const { error: taskErr } = await supabase.from("tasks").update({ status: taskStatus }).eq("id", id);
    if (taskErr) throw taskErr;

    if (pending) {
      await supabase.from("approval_history").insert({
        submission_id: pending.id,
        task_id: id,
        actor_id: ctx.user.id,
        action: history,
        decision_reason: reason || null,
      });
    }

    revalidateTaskViews(id);
    const messages: Record<ReviewDecision, string> = {
      FORWARD: "Livrable validé et transmis pour validation finale.",
      REVISION: "Révision demandée au collaborateur.",
      APPROVE: "Tâche validée définitivement.",
      REJECT: "Tâche refusée.",
    };
    return ok(messages[kind]);
  } catch (err) {
    return fail(err, "Validation impossible.");
  }
}

/** Deposit a deliverable and send the task to validation. */
export async function submitDeliverableAction(
  taskId: string,
  title: string,
  description: string,
  fileUrls: string[] = []
): Promise<ActionResponse<{ id: string; version: number }>> {
  try {
    const parsed = DeliverableSchema.safeParse({ taskId, title, description, fileUrls });
    if (!parsed.success) return invalid(parsed.error.flatten().fieldErrors, "Livrable invalide");
    const data = parsed.data;

    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const task = await loadTask(supabase, data.taskId);

    if (["APPROVED", "DONE", "CANCELLED", "REJECTED"].includes(task.status)) {
      throw new AuthorizationError("Cette tâche est clôturée.");
    }
    if (["COORDINATOR_REVIEW", "SUPER_ADMIN_APPROVAL"].includes(task.status)) {
      throw new AuthorizationError("Un livrable est déjà en cours de validation.");
    }
    if (!(await isAssignee(supabase, data.taskId, ctx.user.id))) {
      throw new AuthorizationError("Seules les personnes assignées peuvent déposer un livrable.");
    }

    const { data: prev } = await supabase
      .from("task_submissions")
      .select("version")
      .eq("task_id", data.taskId)
      .order("version", { ascending: false })
      .limit(1)
      .maybeSingle();
    const version = (prev?.version ?? 0) + 1;

    if (task.status === "TODO" || task.status === "BACKLOG") {
      await supabase.from("tasks").update({ status: "IN_PROGRESS" }).eq("id", data.taskId);
    }

    const { data: sub, error } = await supabase
      .from("task_submissions")
      .insert({
        task_id: data.taskId,
        submitted_by: ctx.user.id,
        version,
        title: data.title,
        description: data.description,
        file_urls: data.fileUrls,
        status: "PENDING_COORDINATOR",
      })
      .select("id, version")
      .single();
    if (error || !sub) throw error ?? new Error("Dépôt impossible");

    const { error: statusErr } = await supabase
      .from("tasks")
      .update({ status: "COORDINATOR_REVIEW", progress: 100 })
      .eq("id", data.taskId);
    if (statusErr) throw statusErr;

    await supabase.from("approval_history").insert({
      submission_id: sub.id,
      task_id: data.taskId,
      actor_id: ctx.user.id,
      action: "SUBMITTED",
      decision_reason: `Version ${version} : ${data.title}`,
    });

    revalidateTaskViews(data.taskId);
    return ok(`Livrable v${version} envoyé en validation.`, sub);
  } catch (err) {
    return fail(err, "Dépôt du livrable impossible.");
  }
}

/** Comment on a task, with optional @mentions (notified by the database). */
export async function addTaskCommentAction(
  taskId: string,
  content: string,
  mentions: string[] = []
): Promise<ActionResponse<{ id: string }>> {
  try {
    const id = uuid.parse(taskId);
    const text = z.string().trim().min(1, "Le commentaire est vide").max(2000, "Commentaire trop long").parse(content);
    const mentionIds = z.array(uuid).max(20).parse(Array.from(new Set(mentions)));
    const ctx = await assertActionProfile();
    const supabase = await createClient();

    const { data, error } = await supabase
      .from("task_comments")
      .insert({ task_id: id, user_id: ctx.user.id, content: text, mentions: mentionIds })
      .select("id")
      .single();
    if (error || !data) throw error ?? new Error("Commentaire impossible");

    revalidatePath(`/dashboard/tasks/${id}`);
    return ok("Commentaire publié.", data);
  } catch (err) {
    return fail(err, "Impossible de publier le commentaire.");
  }
}

export async function deleteTaskCommentAction(commentId: string): Promise<ActionResponse> {
  try {
    const id = uuid.parse(commentId);
    await assertActionProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.from("task_comments").delete().eq("id", id).select("task_id");
    if (error) throw error;
    if (!data?.length) throw new AuthorizationError("Commentaire introuvable ou non autorisé.");
    revalidatePath(`/dashboard/tasks/${data[0].task_id}`);
    return ok("Commentaire supprimé.");
  } catch (err) {
    return fail(err);
  }
}

/** Delete a task (head / executive). */
export async function deleteTaskAction(taskId: string): Promise<ActionResponse> {
  try {
    const id = uuid.parse(taskId);
    const ctx = await assertActionProfile();
    const supabase = await createClient();
    const task = await loadTask(supabase, id);
    if (!canManageDepartment(ctx, task.department_id)) {
      throw new AuthorizationError("Vous ne pouvez pas supprimer cette tâche.");
    }
    const { error } = await supabase.from("tasks").delete().eq("id", id);
    if (error) throw error;
    revalidateTaskViews();
    return ok(`Tâche « ${task.title} » supprimée.`);
  } catch (err) {
    return fail(err, "Suppression impossible.");
  }
}

export interface AssigneeSuggestion {
  user_id: string;
  full_name: string;
  avatar_url: string | null;
  job_title: string | null;
  department_name: string | null;
  same_department: boolean;
  matched_skills: string[];
  load_ratio: number;
  active_tasks: number;
  conflicts: number;
  score: number;
  reasons: string[];
}

/** Smart assignment: ranked collaborators for a department / skills / deadline. */
export async function getAssignmentSuggestionsAction(input: {
  department_id: string;
  required_skills?: string[];
  deadline?: string | null;
  complexity?: number;
}): Promise<ActionResponse<AssigneeSuggestion[]>> {
  try {
    const params = z
      .object({
        department_id: uuid,
        required_skills: z.array(z.string().max(40)).max(12).default([]),
        deadline: z.string().datetime({ offset: true }).nullable().optional(),
        complexity: z.coerce.number().int().min(1).max(5).default(2),
      })
      .parse(input);
    const ctx = await assertActionProfile();
    if (!canManageDepartment(ctx, params.department_id)) return ok("", []);

    const supabase = await createClient();
    const { data, error } = await supabase.rpc("suggest_assignees", {
      p_department_id: params.department_id,
      p_required_skills: params.required_skills,
      p_deadline: params.deadline ?? undefined,
      p_complexity: params.complexity,
      p_limit: 6,
    });
    if (error) throw error;
    return ok(
      "",
      (data || []).map((s) => ({
        user_id: s.user_id ?? "",
        full_name: s.full_name ?? "",
        avatar_url: s.avatar_url,
        job_title: s.job_title,
        department_name: s.department_name,
        same_department: Boolean(s.same_department),
        matched_skills: s.matched_skills ?? [],
        load_ratio: Number(s.load_ratio ?? 0),
        active_tasks: s.active_tasks ?? 0,
        conflicts: s.conflicts ?? 0,
        score: Number(s.score ?? 0),
        reasons: s.reasons ?? [],
      }))
    );
  } catch (err) {
    return fail(err, "Suggestions indisponibles.");
  }
}

