"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { assertActionProfile, AuthorizationError, isExecutiveRole } from "@/lib/auth/rbac";
import { getPublicEnv } from "@/lib/env";
import { compact, fail, invalid, ok, type ActionResponse } from "@/lib/action-utils";

const skills = z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20);

const MyProfileSchema = z.object({
  full_name: z.string().trim().min(2, "Nom trop court").max(100),
  job_title: z.string().trim().max(120).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  bio: z.string().trim().max(600).optional().nullable(),
  skills: skills.default([]),
});

export async function updateMyProfileAction(raw: unknown): Promise<ActionResponse> {
  try {
    const ctx = await assertActionProfile();
    const parsed = MyProfileSchema.safeParse(raw);
    if (!parsed.success) return invalid(parsed.error.flatten().fieldErrors, "Profil invalide");
    const d = parsed.data;
    const supabase = await createClient();
    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: d.full_name,
        job_title: d.job_title || null,
        phone: d.phone || null,
        bio: d.bio || null,
        skills: Array.from(new Set(d.skills)),
      })
      .eq("id", ctx.user.id);
    if (error) throw error;
    revalidatePath("/dashboard", "layout");
    return ok("Profil mis à jour.");
  } catch (err) {
    return fail(err, "Mise à jour du profil impossible.");
  }
}

/** Stores the public URL of a photo previously uploaded to avatars/<uid>/… */
export async function setAvatarAction(publicUrl: string | null): Promise<ActionResponse> {
  try {
    const ctx = await assertActionProfile();
    if (publicUrl !== null) {
      const { supabaseUrl } = getPublicEnv();
      const expected = `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/avatars/${ctx.user.id}/`;
      if (!publicUrl.startsWith(expected)) throw new AuthorizationError("URL de photo invalide.");
    }
    const supabase = await createClient();
    const { error } = await supabase.from("profiles").update({ avatar_url: publicUrl }).eq("id", ctx.user.id);
    if (error) throw error;
    revalidatePath("/dashboard", "layout");
    return ok(publicUrl ? "Photo de profil mise à jour." : "Photo supprimée.");
  } catch (err) {
    return fail(err, "Photo impossible à enregistrer.");
  }
}

const MemberSchema = z.object({
  job_title: z.string().trim().max(120).optional().nullable(),
  skills: skills.optional(),
  weekly_capacity_hours: z.coerce.number().int().min(1).max(80).optional(),
});

/** Leadership maintains fonction / skills / capacity of their collaborators. */
export async function updateMemberProfileAction(userId: string, raw: unknown): Promise<ActionResponse> {
  try {
    const id = z.string().uuid().parse(userId);
    const ctx = await assertActionProfile();
    const parsed = MemberSchema.safeParse(raw);
    if (!parsed.success) return invalid(parsed.error.flatten().fieldErrors);
    if (!isExecutiveRole(ctx.profile.role) && ctx.managedDepartmentIds.length === 0 && id !== ctx.user.id) {
      throw new AuthorizationError("Action réservée aux responsables.");
    }
    const supabase = await createClient();
    const patch = compact(parsed.data);
    const { data, error } = await supabase.from("profiles").update(patch).eq("id", id).select("id");
    if (error) throw error;
    if (!data?.length) throw new AuthorizationError("Ce collaborateur n'est pas dans votre périmètre.");
    revalidatePath(`/dashboard/users/${id}`);
    revalidatePath("/dashboard/users");
    return ok("Profil du collaborateur mis à jour.");
  } catch (err) {
    return fail(err);
  }
}

const PreferencesSchema = z.object({
  language: z.enum(["fr", "ar", "en"]).optional(),
  theme: z.enum(["dark", "light", "system"]).optional(),
  email_notifications: z.boolean().optional(),
  push_notifications: z.boolean().optional(),
});

export async function updatePreferencesAction(raw: unknown): Promise<ActionResponse> {
  try {
    const ctx = await assertActionProfile();
    const d = PreferencesSchema.parse(raw);
    const supabase = await createClient();
    const patch = compact(d);
    const { error } = await supabase.from("user_preferences").update(patch).eq("user_id", ctx.user.id);
    if (error) throw error;
    return ok("Préférences enregistrées.");
  } catch (err) {
    return fail(err);
  }
}
