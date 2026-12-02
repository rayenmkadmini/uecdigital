"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { assertActionProfile, AuthorizationError } from "@/lib/auth/rbac";
import { fail, invalid, ok, type ActionResponse } from "@/lib/action-utils";
import { blendEvaluationScore } from "@/lib/insights";

const EvaluationSchema = z
  .object({
    user_id: z.string().uuid(),
    period_type: z.enum(["WEEKLY", "MONTHLY"]),
    period_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    period_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    quality_score: z.coerce.number().int().min(1).max(5),
    collaboration_score: z.coerce.number().int().min(1).max(5).optional().nullable(),
    autonomy_score: z.coerce.number().int().min(1).max(5).optional().nullable(),
    strengths: z.string().trim().max(2000).optional().nullable(),
    improvements: z.string().trim().max(2000).optional().nullable(),
    comment: z.string().trim().max(4000).optional().nullable(),
  })
  .refine((d) => d.period_end >= d.period_start, { message: "Période invalide", path: ["period_end"] });

export interface EvaluationPreview {
  objective_score: number | null;
  final_score: number;
  metrics: Record<string, number | null>;
}

async function computeObjective(supabase: Awaited<ReturnType<typeof createClient>>, userId: string, start: string, end: string) {
  const { data, error } = await supabase.rpc("get_team_performance", { p_start: start, p_end: end });
  if (error) throw error;
  const row = (data || []).find((r) => r.user_id === userId);
  if (!row) throw new AuthorizationError("Vous ne pouvez pas évaluer ce collaborateur.");
  return {
    objective: row.score === null ? null : Number(row.score),
    metrics: {
      tasks_assigned: row.tasks_assigned,
      tasks_completed: row.tasks_completed,
      completed_points: row.completed_points === null ? null : Number(row.completed_points),
      on_time_rate: row.on_time_rate === null ? null : Number(row.on_time_rate),
      first_pass_rate: row.first_pass_rate === null ? null : Number(row.first_pass_rate),
      overdue_open: row.overdue_open,
      attendance_rate: row.attendance_rate === null ? null : Number(row.attendance_rate),
      projects_contributed: row.projects_contributed,
      productivity_score: row.productivity_score === null ? null : Number(row.productivity_score),
    } as Record<string, number | null>,
    departmentId: row.department_id,
  };
}

/** Objective metrics for the period (shown in the evaluation form before saving). */
export async function previewEvaluationAction(input: {
  user_id: string;
  period_start: string;
  period_end: string;
  quality_score?: number;
  collaboration_score?: number | null;
  autonomy_score?: number | null;
}): Promise<ActionResponse<EvaluationPreview>> {
  try {
    await assertActionProfile();
    const supabase = await createClient();
    const { objective, metrics } = await computeObjective(supabase, input.user_id, input.period_start, input.period_end);
    return ok("", {
      objective_score: objective,
      metrics,
      final_score: blendEvaluationScore(objective, input.quality_score ?? 3, input.collaboration_score, input.autonomy_score),
    });
  } catch (err) {
    return fail(err, "Indicateurs indisponibles.");
  }
}

/** Weekly / monthly evaluation, weighted by task complexity through the objective score. */
export async function saveEvaluationAction(raw: unknown): Promise<ActionResponse<{ id: string }>> {
  try {
    const ctx = await assertActionProfile();
    const parsed = EvaluationSchema.safeParse(raw);
    if (!parsed.success) return invalid(parsed.error.flatten().fieldErrors, "Évaluation invalide");
    const d = parsed.data;
    if (d.user_id === ctx.user.id) throw new AuthorizationError("Vous ne pouvez pas vous auto-évaluer.");

    const supabase = await createClient();
    const { objective, metrics, departmentId } = await computeObjective(supabase, d.user_id, d.period_start, d.period_end);
    const final = blendEvaluationScore(objective, d.quality_score, d.collaboration_score, d.autonomy_score);

    const { data, error } = await supabase
      .from("evaluations")
      .upsert(
        {
          user_id: d.user_id,
          evaluator_id: ctx.user.id,
          department_id: departmentId,
          period_type: d.period_type,
          period_start: d.period_start,
          period_end: d.period_end,
          quality_score: d.quality_score,
          collaboration_score: d.collaboration_score ?? null,
          autonomy_score: d.autonomy_score ?? null,
          objective_score: objective,
          final_score: final,
          metrics,
          strengths: d.strengths || null,
          improvements: d.improvements || null,
          comment: d.comment || null,
        },
        { onConflict: "user_id,period_type,period_start" }
      )
      .select("id")
      .single();
    if (error || !data) throw error ?? new Error("Enregistrement impossible");

    revalidatePath("/dashboard/performance");
    revalidatePath(`/dashboard/users/${d.user_id}`);
    return ok(`Évaluation enregistrée (score ${Math.round(final)}/100).`, data);
  } catch (err) {
    return fail(err, "Évaluation impossible.");
  }
}

export async function deleteEvaluationAction(id: string): Promise<ActionResponse> {
  try {
    const evalId = z.string().uuid().parse(id);
    await assertActionProfile();
    const supabase = await createClient();
    const { data, error } = await supabase.from("evaluations").delete().eq("id", evalId).select("user_id");
    if (error) throw error;
    if (!data?.length) throw new AuthorizationError("Suppression réservée à la direction.");
    revalidatePath("/dashboard/performance");
    revalidatePath(`/dashboard/users/${data[0].user_id}`);
    return ok("Évaluation supprimée.");
  } catch (err) {
    return fail(err);
  }
}
